//! S7: cancelling the Editing operations that loop over the occurrences of a text (record
//! `uo-docx-d3.md` §9 "S7"). The caller (the .NET facade, from a `CancellationToken`
//! registration) raises a flag from any thread; the operation checks it before each occurrence and
//! every [`STRIDE`] items of the walks done for one occurrence, so it stops within one step of
//! those walks. A cancelled operation fails with [`ErrorKind::Cancelled`](super::ErrorKind) and
//! leaves the document as it was before the call ([`super::DocxDocument::all_or_nothing`]).

use std::sync::atomic::{AtomicBool, Ordering};

use super::error::{ApiError, Result};

/// How many items (runs, characters, candidates) a walk handles between two checks.
pub const STRIDE: usize = 256;

/// A cancellation flag, or none ([`Cancel::NONE`]: never cancelled).
#[derive(Debug, Clone, Copy, Default)]
pub struct Cancel<'a> {
    flag: Option<&'a AtomicBool>,
}

impl<'a> Cancel<'a> {
    /// No flag: the operation runs to the end.
    pub const NONE: Cancel<'static> = Cancel { flag: None };

    pub fn new(flag: Option<&'a AtomicBool>) -> Self {
        Cancel { flag }
    }

    /// There is a flag (the operation can be cancelled, so it runs all or nothing).
    #[inline]
    pub fn has_flag(&self) -> bool {
        self.flag.is_some()
    }

    /// The flag was raised.
    #[inline]
    pub fn is_raised(&self) -> bool {
        self.flag.is_some_and(|f| f.load(Ordering::Relaxed))
    }

    /// `Err(Cancelled)` once the flag is raised.
    #[inline]
    pub fn check(&self) -> Result<()> {
        if self.is_raised() { Err(ApiError::cancelled()) } else { Ok(()) }
    }

    /// [`Cancel::check`] at every [`STRIDE`]-th item of a walk (item 0 included).
    #[inline]
    pub fn check_at(&self, item: usize) -> Result<()> {
        if item.is_multiple_of(STRIDE) { self.check() } else { Ok(()) }
    }
}
