//! Formulas compiled to flat instruction lists (stage 5, record `uo-calc.md` "Stage 5 — evaluator to Excel's speed").
//!
//! A formula's top level — its operators, parentheses, literals, own-sheet cell operands and the calls of registered
//! functions — becomes a postfix list of [`Op`]s run by [`crate::eval::Evaluator::eval_program`] over the evaluator's
//! value stack, in exactly the order of the operator machine (`Work`: left operand, its conversion, right operand, its
//! conversion, the operator). Everything else (function arguments, names, references with a sheet, structured
//! references, array constants, `:`/` `/`,`) is one [`Op::Sub`]: the tree evaluator runs that node as before. The list
//! is compiled once per hash-consed tree (the engine keeps it per static-precedent template, so a filled-down column
//! or a shared formula compiles once) and evaluating it allocates nothing.
//!
//! Equal by construction: each op calls the same evaluator steps as the machine (`operand`, `bin_apply`,
//! `unary_apply`, `apply`, `eval_inner`); the only shortcuts are pre-decoded cell offsets (an integer offset that lands
//! on the sheet is the `wrapRow`/`wrapCol` identity) and the two-number arithmetic `scalar_op` already special-cases.

use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};

use crate::ast::{Ast, BinOp, FnName, Node, NodeId, Part, Span, UnaryOp};
use crate::fnreg::FnIx;
use crate::key::{MAX_COL, MAX_ROW};
use crate::value::{Scalar, StrRef};

/// A pre-decoded row or column of an own-sheet cell operand.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum CellPart {
    /// Absolute, an index on the sheet.
    Abs(u32),
    /// Relative, an integer offset (|offset| ≤ 2^28).
    Rel(i32),
    /// Anything else: the evaluator's `part` (absent → `#REF!`, side-table offsets, absolute values off the sheet).
    Slow(Part),
}

/// One instruction.
#[derive(Clone, Copy, Debug)]
pub(crate) enum Op {
    /// A literal.
    Push(Scalar),
    /// An own-sheet cell whose value the parent operator converts at once (`Work::Operand` of a `Node::Cell`).
    Cell(CellPart, CellPart),
    /// A node evaluated by the tree evaluator (`Work::Eval` of a non-operator node, or an operator subtree that is not
    /// compiled: `eval_inner(node, scope, false)`).
    Sub(NodeId),
    /// A registered function called at the top level (no LET/LAMBDA environment: `func_call` reduces to `apply`);
    /// the next `Span::len` ops are its arguments ([`Op::Arg`]).
    Call(FnIx, Span),
    /// An argument of the [`Op::Call`] before it, decided at compile time from its node and the function's mode.
    Arg(ArgOp),
    /// The left operand's `operand` conversion (`Work::Left`).
    Conv,
    /// The right operand's conversion and the operator (`Work::Apply`); `bool` = the formula's last `+`/`-`.
    Bin(BinOp, bool),
    /// `-` or `%` over the operand (`Work::Unary`).
    Unary(UnaryOp),
    /// First op of a list whose every value is a scalar (literals, own-sheet cells, operators): it runs on a small
    /// stack of `Scalar`s instead of the evaluator's value stack.
    Scalars,
}

/// How `apply` gets one argument (its mode and node are fixed by the tree).
#[derive(Clone, Copy, Debug)]
pub(crate) enum ArgOp {
    /// A lazy argument: a thunk of the node at the call's scope.
    Lazy(NodeId),
    /// An omitted argument (`Node::Missing`) of a non-lazy mode.
    Missing,
    /// A literal (`leaf` of a number, text, boolean or error).
    Val(Scalar),
    /// An own-sheet cell: the reference itself (`leaf`), read later by `apply_fn` as before.
    Cell(CellPart, CellPart),
    /// Anything else: `eval_node`.
    Eval(NodeId),
}

/// Deepest stack of a [`Op::Scalars`] list.
pub(crate) const SCALAR_DEPTH: usize = 16;

/// Marks a just-compiled list `code[start..]` as [`Op::Scalars`] when it is one.
fn mark_scalars(code: &mut Vec<Op>, start: usize) {
    let mut depth = 0usize;
    for op in &code[start..] {
        match op {
            Op::Push(_) | Op::Cell(..) => {
                depth += 1;
                if depth > SCALAR_DEPTH {
                    return;
                }
            }
            Op::Bin(..) => depth = depth.saturating_sub(1),
            Op::Unary(_) => {}
            Op::Sub(_) | Op::Call(..) | Op::Arg(_) | Op::Conv | Op::Scalars => return,
        }
    }
    code.insert(start, Op::Scalars);
}

/// Where the compiled lists live. A template used by two formulas or more (a filled-down column, a shared formula)
/// keeps its list; a formula whose tree is its own (a distinct literal in every row) is compiled into a scratch list
/// at each evaluation, so the engine keeps no memory per such formula (record: B/formula unchanged).
#[derive(Debug, Default)]
pub(crate) struct Progs {
    code: Vec<Op>,
    lists: Vec<(u32, u32)>,
    /// Shared template → the list of its plain tree and of its legacy rewrite ([`UNCOMPILED`], [`TREE`] or an index
    /// in `lists`).
    slots: HashMap<u32, [u32; 2], BuildHasherDefault<IdHash>>,
    /// The list of an unshared formula, rebuilt at each evaluation.
    pub(crate) scratch: Vec<Op>,
    tasks: Vec<Task>,
    /// The last slot answered: (template, exec, slot) — a column of one shared formula hits it every time.
    last: Option<(u32, bool, u32)>,
}

/// Not compiled yet.
pub(crate) const UNCOMPILED: u32 = u32::MAX;
/// Compiled to nothing: the tree evaluator runs the formula (its root is not worth a list).
pub(crate) const TREE: u32 = u32::MAX - 1;

/// A multiplicative hash of a `u32` key (template indices).
#[derive(Default)]
pub(crate) struct IdHash(u64);

impl Hasher for IdHash {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.0 = (self.0.rotate_left(8) ^ u64::from(b)).wrapping_mul(0x9E37_79B9_7F4A_7C15);
        }
    }
    fn write_u32(&mut self, x: u32) {
        self.0 = (self.0 ^ u64::from(x)).wrapping_mul(0x9E37_79B9_7F4A_7C15);
    }
}

impl Progs {
    /// The slot of a shared template (`exec` = the legacy rewrite), compiling `root` on first use.
    pub(crate) fn shared(&mut self, ast: &Ast, tpl: u32, exec: bool, root: NodeId) -> u32 {
        if let Some((t, x, slot)) = self.last
            && t == tpl
            && x == exec
        {
            return slot;
        }
        let e = usize::from(exec);
        let slot = self.slots.get(&tpl).map_or(UNCOMPILED, |s| s[e]);
        if slot != UNCOMPILED {
            self.last = Some((tpl, exec, slot));
            return slot;
        }
        let start = self.code.len();
        let v = if compile(ast, root, &mut self.code, &mut self.tasks) {
            mark_scalars(&mut self.code, start);
            self.lists.push((start as u32, (self.code.len() - start) as u32));
            (self.lists.len() - 1) as u32
        } else {
            self.code.truncate(start);
            TREE
        };
        self.slots.entry(tpl).or_insert([UNCOMPILED; 2])[e] = v;
        self.last = Some((tpl, exec, v));
        v
    }

    /// Compiles an unshared formula into [`Progs::scratch`]; `false` = the tree evaluator runs it.
    pub(crate) fn scratch(&mut self, ast: &Ast, root: NodeId) -> bool {
        self.scratch.clear();
        let ok = compile(ast, root, &mut self.scratch, &mut self.tasks);
        if ok {
            mark_scalars(&mut self.scratch, 0);
        }
        ok
    }

    /// The instructions of a list.
    pub(crate) fn code(&self, list: u32) -> &[Op] {
        let (s, n) = self.lists[list as usize];
        &self.code[s as usize..(s + n) as usize]
    }

    /// Heap bytes.
    pub(crate) fn heap_bytes(&self) -> usize {
        (self.code.capacity() + self.scratch.capacity()) * core::mem::size_of::<Op>()
            + self.tasks.capacity() * core::mem::size_of::<Task>()
            + self.lists.capacity() * 8
            + self.slots.capacity() * 13
    }

    /// Drops every list (`clear_caches`; recompiled on demand).
    pub(crate) fn release(&mut self) {
        *self = Self::default();
    }
}

/// The row/column of a [`CellPart`] at the formula's cell (`None` = `#REF!`): `part` + the `NaN` test of `work_cell`.
#[inline]
pub(crate) fn resolve(ast: &Ast, p: CellPart, base: u32, row: bool) -> Option<u32> {
    match p {
        CellPart::Abs(i) => Some(i),
        CellPart::Rel(d) => {
            let max = if row { MAX_ROW } else { MAX_COL };
            match u32::try_from(i64::from(base) + i64::from(d)) {
                Ok(x) if x <= max => Some(x),
                // off the sheet: the wrap on doubles (finite, inside the sheet)
                _ => {
                    let x = f64::from(base) + f64::from(d);
                    Some(crate::cast::to_u32(if row { crate::a1::wrap_row(x) } else { crate::a1::wrap_col(x) }))
                }
            }
        }
        CellPart::Slow(p) => {
            let v = match ast.part(p) {
                None => f64::NAN,
                Some(r) if r.abs => r.n,
                Some(r) => {
                    let x = f64::from(base) + r.n;
                    if row { crate::a1::wrap_row(x) } else { crate::a1::wrap_col(x) }
                }
            };
            (!v.is_nan()).then(|| crate::cast::to_u32(v))
        }
    }
}

fn part(ast: &Ast, p: Part) -> CellPart {
    let Some(r) = ast.part(p) else { return CellPart::Slow(p) };
    if r.abs {
        // only an index that `to_u32` reads back unchanged
        if r.n >= 0.0 && r.n <= f64::from(MAX_ROW.max(MAX_COL)) {
            let i = crate::cast::to_u32(r.n);
            if f64::from(i) == r.n {
                return CellPart::Abs(i);
            }
        }
        return CellPart::Slow(p);
    }
    if r.n.abs() <= f64::from(1u32 << 28) {
        let i = crate::cast::to_i32_small(r.n);
        if f64::from(i) == r.n && !(r.n == 0.0 && r.n.is_sign_negative()) {
            return CellPart::Rel(i);
        }
    }
    CellPart::Slow(p)
}

const fn is_ref_op(op: BinOp) -> bool {
    matches!(op, BinOp::Range | BinOp::Isect | BinOp::Union)
}

/// A node whose compiled code leaves a scalar or an array (no `operand` conversion needed after it).
fn converted(ast: &Ast, n: NodeId, operand: bool) -> bool {
    match *ast.node(n) {
        Node::Num { .. } | Node::Str(_) | Node::Bool(_) | Node::Err(_) => true,
        Node::Cell { sheet: 0, .. } => operand,
        Node::Bin { op, .. } => !is_ref_op(op),
        Node::Unary { op, .. } => op != UnaryOp::Plus,
        _ => false,
    }
}

/// A registered function the top level calls directly (`func` → `func_call` → `apply` with no environment).
fn direct_call(ast: &Ast, name: FnName, prefix: u32) -> Option<FnIx> {
    let FnName::Known(ix) = name else { return None };
    ix.entry().def.as_ref()?;
    if crate::eval::is_intrinsic(ast.fn_name(name)) {
        return None;
    }
    if prefix != 0 && crate::eval::is_udf_prefix(ast.str(crate::ast::StrIx(prefix - 1))) {
        return None;
    }
    Some(ix)
}

#[derive(Debug)]
enum Task {
    /// A node: (id, operand position, the formula's last `+`/`-`).
    Node(NodeId, bool, bool),
    Emit(Op),
}

/// Compiles a formula's root (iterative: operator chains have no depth limit, A2-2). `false` = nothing to gain (the
/// root is a node the tree evaluator handles alone).
fn compile(ast: &Ast, root: NodeId, out: &mut Vec<Op>, stack: &mut Vec<Task>) -> bool {
    let top = matches!(ast.node(root), Node::Bin { op: BinOp::Add | BinOp::Sub, .. });
    match *ast.node(root) {
        Node::Paren(_) | Node::Bin { .. } | Node::Unary { .. } => {}
        Node::Fn { name, prefix, .. } if direct_call(ast, name, prefix).is_some() => {}
        _ => return false,
    }
    stack.clear();
    stack.push(Task::Node(root, false, top));
    while let Some(t) = stack.pop() {
        let (n, operand, top) = match t {
            Task::Emit(op) => {
                out.push(op);
                continue;
            }
            Task::Node(n, o, t) => (n, o, t),
        };
        match *ast.node(n) {
            Node::Paren(e) => stack.push(Task::Node(e, false, false)),
            Node::Bin { op, a, b } if !is_ref_op(op) => {
                stack.push(Task::Emit(Op::Bin(op, top)));
                stack.push(Task::Node(b, true, false));
                if !converted(ast, a, true) {
                    stack.push(Task::Emit(Op::Conv));
                }
                stack.push(Task::Node(a, true, false));
            }
            Node::Unary { op: UnaryOp::Plus, e } => stack.push(Task::Node(e, false, false)),
            Node::Unary { op, e } => {
                stack.push(Task::Emit(Op::Unary(op)));
                stack.push(Task::Node(e, true, false));
            }
            Node::Cell { sheet: 0, row, col } if operand => out.push(Op::Cell(part(ast, row), part(ast, col))),
            Node::Num { v, .. } => out.push(Op::Push(Scalar::Num(v))),
            Node::Str(t) => out.push(Op::Push(Scalar::Str(StrRef::Lit(t.0)))),
            Node::Bool(b) => out.push(Op::Push(Scalar::Bool(b))),
            Node::Err(e) => out.push(Op::Push(Scalar::Err(e))),
            Node::Fn { name, prefix, args, .. } => match direct_call(ast, name, prefix) {
                Some(ix) => {
                    out.push(Op::Call(ix, args));
                    let meta = ix.entry().def.as_ref();
                    for (i, &a) in ast.kids(args).iter().enumerate() {
                        let lazy = meta.is_some_and(|m| m.arg_mode(i) == crate::fnreg::ArgMode::Lazy);
                        out.push(Op::Arg(match *ast.node(a) {
                            _ if lazy => ArgOp::Lazy(a),
                            Node::Missing => ArgOp::Missing,
                            Node::Num { v, .. } => ArgOp::Val(Scalar::Num(v)),
                            Node::Str(t) => ArgOp::Val(Scalar::Str(StrRef::Lit(t.0))),
                            Node::Bool(b) => ArgOp::Val(Scalar::Bool(b)),
                            Node::Err(e) => ArgOp::Val(Scalar::Err(e)),
                            Node::Cell { sheet: 0, row, col } => ArgOp::Cell(part(ast, row), part(ast, col)),
                            _ => ArgOp::Eval(a),
                        }));
                    }
                }
                None => out.push(Op::Sub(n)),
            },
            _ => out.push(Op::Sub(n)),
        }
    }
    true
}
