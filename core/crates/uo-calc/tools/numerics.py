"""Exact values of the numeric functions, for tests/numerics.rs.

    python -I core/crates/uo-calc/tools/numerics.py            (about seven minutes)

It writes tests/captures/numerics.tsv.gz: the function, its arguments, one or two exact values and the relative tolerance. Everything is computed here
in decimal arithmetic of 60 digits or more, from the definitions: the error functions, the normal, gamma and beta distributions by series
of positive terms (DLMF 7.6.2, 8.7.1, 8.17.8) and one continued fraction for the far tail (8.9.2), the logarithm of the gamma function by Stirling's
series over 60, the beta distribution of two large parameters by the integral of its density, the inverse normal by Newton's method, the hypergeometric distribution with whole numbers. The arguments cross each limit
between the forms of the Rust functions, by one unit of the last place on each side.
"""

import functools
import gzip
import math
import os
import random
from decimal import Decimal as D
from decimal import getcontext, localcontext
from fractions import Fraction

getcontext().prec = 60
getcontext().Emin = -(10**9)
getcontext().Emax = 10**9

HALF = D("0.5")


# ---------------------------------------------------------------- the functions


def decimal(f):
    return D(f.numerator) / D(f.denominator)


@functools.lru_cache(None)
def bernoulli(n):
    """B_0 to B_n."""
    b = [Fraction(1)]
    for m in range(1, n + 1):
        b.append(-sum(math.comb(m + 1, k) * b[k] for k in range(m)) / (m + 1))
    return b


@functools.lru_cache(None)
def pi(digits):
    with localcontext() as c:
        c.prec = digits + 10

        def arctan(n):  # of 1/n
            t = s = D(1) / n
            k = 1
            while True:
                t = -t / (n * n)
                k += 2
                u = s + t / k
                if u == s:
                    return s
                s = u

        return 4 * (4 * arctan(5) - arctan(239))  # Machin


def ln_gamma(z):
    digits = getcontext().prec
    with localcontext() as c:
        c.prec = digits + 20
        shift, z = D(1), +D(z)
        while z < max(60, 2 * digits):
            shift *= z
            z += 1
        s = (z - HALF) * z.ln() - z + (2 * pi(digits + 20)).ln() / 2
        b, t = bernoulli(80), z
        for k in range(1, 40):
            u = decimal(b[2 * k]) / (2 * k * (2 * k - 1)) / t
            s += u
            t *= z * z
            if abs(u) < D(10) ** (-digits - 15):
                break
        r = s - shift.ln()
    return +r


def error_functions(x):
    """(erf x, erfc x)"""
    x = D(x)
    z = abs(x)
    with localcontext() as c:
        c.prec = 65 + int(float(z * z) / 2.3)
        t = s = z
        k = 0
        while True:
            k += 1
            t = t * 2 * z * z / (2 * k + 1)
            u = s + t
            if u == s:
                break
            s = u
        e = 2 / pi(c.prec).sqrt() * (-z * z).exp() * s
        q = 1 - e
        if x < 0:
            e, q = -e, 2 - q
    return +e, +q


def inverse_normal(p):
    from statistics import NormalDist  # only the start of Newton's method

    p = D(p)
    if p == HALF:
        return D(0)
    upper = p > HALF
    tail = 1 - p if upper else p
    x = D(NormalDist().inv_cdf(float(tail)))
    for _ in range(4):
        with localcontext() as c:
            c.prec = 90
            below = error_functions(-x / D(2).sqrt())[1] / 2
        x -= (below - tail) / ((-x * x / 2).exp() / (2 * pi(60)).sqrt())
    return -x if upper else x


def gamma_tails(a, x):
    """(P(a, x), Q(a, x))"""
    a, x = D(a), D(x)
    ln_density = float(a) * math.log(float(x) / float(a)) - (float(x) - float(a))
    with localcontext() as c:
        c.prec = 90
        w = (a * x.ln() - x - ln_gamma(a + 1)).exp()
        if x > a + 1 and ln_density < -45:  # a small Q: its fraction, by convergents
            b = x + 1 - a
            a0, b0, a1, b1, k = D(0), D(1), D(1), b, 0
            v = a1 / b1
            while True:
                k += 1
                n = k * (a - k)
                b += 2
                a0, a1 = a1, b * a1 + n * a0
                b0, b1 = b1, b * b1 + n * b0
                if b1 == 0:
                    continue
                u = a1 / b1
                if abs(u - v) <= abs(u) * D(10) ** -70:
                    break
                v = u
            q = w * a * u
            return +(1 - q), +q
        t = s = D(1)
        k, enough = a, D(10) ** -85
        while True:
            k += 1
            t = t * x / k
            s += t
            if k > x and t < s * enough * (1 - x / k):
                break
        p = w * s
        q = 1 - p
    return +p, +q


def beta_tails(x, a, b):
    """(I_x(a, b), 1 - I_x(a, b)); OverflowError when the series is too long"""
    x, a, b = D(x), D(a), D(b)
    with localcontext() as c:
        c.prec = 400
        y, n = 1 - x, a + b

    def terms(x, y, a):
        rate = float(y) if float(y) < 0.1 else -math.log(float(x))
        return max(0.0, float((n * x - a - 1) / y)) + 160 / max(rate, 1e-300)

    ln_density = float(a * (n * x / a).ln() + b * (n * y / b).ln())
    left_is_small = x * n <= a
    left, right = terms(x, y, a), terms(y, x, b)
    use_left = left_is_small if (left if left_is_small else right) < 20000 or ln_density < -46 else left <= right
    if not use_left:
        x, y, a, b = y, x, b, a
    with localcontext() as c:
        c.prec = 100
        w = (a * x.ln() + b * y.ln() + ln_gamma(n) - ln_gamma(a) - ln_gamma(b)).exp() / a
        t = s = D(1)
        k, enough = 0, D(10) ** -90
        while True:
            r = (n + k) * x / (a + 1 + k)
            t *= r
            s += t
            k += 1
            if r < 1 and t < s * enough * (1 - r if b > 1 else y):
                break
            if k > 3_000_000:
                raise OverflowError
        p = w * s
        q = 1 - p
    return (+p, +q) if use_left else (+q, +p)


@functools.lru_cache(None)
def gauss_legendre(n):
    """The points and the weights of the rule of n points in [-1, 1], by Newton's method on the Legendre polynomial."""
    rule = []
    for i in range(n):
        x = D(math.cos(math.pi * (i + 0.75) / (n + 0.5)))
        for _ in range(6):
            before, at = D(1), x
            for k in range(2, n + 1):
                before, at = at, ((2 * k - 1) * x * at - (k - 1) * before) / k
            slope = n * (x * at - before) / (x * x - 1)
            x -= at / slope
        rule.append((x, 2 / ((1 - x * x) * slope * slope)))
    return rule


def beta_tails_of_large(x, a, b):
    """The same for two parameters over some thousands: the density, integrated away from the mean over 45 standard deviations."""
    x, a, b = D(x), D(a), D(b)
    n = a + b
    sd = (a * b / (n * n * (n + 1))).sqrt()
    ln_one_over_beta = ln_gamma(n) - ln_gamma(a) - ln_gamma(b)
    upper = x > a / n
    end = min(D(1), x + 45 * sd) if upper else max(D(0), x - 45 * sd)
    width = (end - x) / 70
    tail = D(0)
    for i in range(70):
        middle = x + width * (i + HALF)
        for t, weight in gauss_legendre(20):
            at = middle + width / 2 * t
            tail += weight * (ln_one_over_beta + (a - 1) * at.ln() + (b - 1) * (1 - at).ln()).exp()
    tail *= abs(width) / 2
    return (1 - tail, tail) if upper else (tail, 1 - tail)


def digamma(z):
    s, z = D(0), D(z)
    while z < 120:
        s -= 1 / z
        z += 1
    b = bernoulli(80)
    return s + z.ln() - 1 / (2 * z) - sum(decimal(b[2 * k]) / (2 * k * z ** (2 * k)) for k in range(1, 40))


def beta_tails_of_tiny(x, y, a, b):
    """The same for a under 1E-30 and y = 1 - x: 1 - I = a * (the integral of (1 - t)^(b-1)/t from x to 1), and what is left out is a times smaller."""
    x, y, a, b = D(x), D(y), D(a), D(b)
    s, k = D(0), 0
    if b * x < 30:
        # 1/t integrated apart from the powers of t
        power = D(1)
        while True:
            k += 1
            power *= (k - b) * x / k
            s -= power / k
            if abs(power) < D(10) ** -50 and k > b * x:
                break
        s += digamma(1) - digamma(b) - x.ln()
    else:
        # 1/t = 1 + (1-t) + (1-t)^2 + ...
        while True:
            term = y ** (b + k) / (b + k)
            s += term
            k += 1
            if term <= s * D(10) ** -40:
                break
    return 1 - a * s, a * s


def hypergeometric(x, n, m, pop):
    """The density and the cumulative distribution."""
    lo, hi, whole = max(0, n - pop + m), min(n, m), math.comb(pop, n)

    def ways(k):
        return math.comb(m, k) * math.comb(pop - m, n - k) if lo <= k <= hi else 0

    return Fraction(ways(x), whole), Fraction(sum(ways(k) for k in range(lo, min(x, hi) + 1)), whole)


# ---------------------------------------------------------------- the arguments


def up(x):
    return math.nextafter(x, math.inf)


def down(x):
    return math.nextafter(x, 0)


def beside(*xs):
    return [v for x in xs for v in (down(x), x, up(x))]


rows = []


def add(function, args, values, tolerance):
    args = " ".join(a if isinstance(a, str) else repr(float(a)) for a in args)
    texts = ["0" if v == 0 else format(v, ".20e") for v in values]
    rows.append("\t".join([function, args, *texts, tolerance]))


def error_rows():
    xs = [5e-324, 1e-310, 2.3e-308, 1e-300, 1e-100, 1e-20, 1e-17, 1e-10, 1e-8, 1e-5, 0.001, 0.01, 0.1, 0.2, 0.25, 0.3, 0.4, 0.49]
    xs += beside(0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 4.5, 5.0, 5.93)
    xs += [6.0, 7.0, 8.5, 10.0, 12.3, 15.0, 18.7, 20.0, 22.2, 24.0, 25.5, 26.0]
    xs += sorted(random.uniform(0, 26) for _ in range(120))
    for x in xs:
        e, q = error_functions(x)
        add("erf", [x], [e], "9e-16")
        add("erfc", [x], [q], "9e-16")
        add("erfc", [-x], [error_functions(-x)[1]], "9e-16")
        # the square is rounded, and the argument of EXP with it
        add("erf_xl", [x], [e], "9e-16")
        add("erfc_xl", [x], [q], repr(9e-16 + 2.3e-16 * x * x))


def inverse_normal_rows():
    ps = [1e-300, 1e-250, 1e-200, 1e-150, 1e-100, 1e-50, 1e-30, 1e-20, 1e-16, 1e-15, 1.3e-11, 1.4e-11, 1e-10, 1e-8, 1e-5, 0.001, 0.01, 0.02425]
    ps += beside(0.05, 0.075, 0.1, 0.25, 0.49, 0.51, 0.75, 0.9, 0.925, 0.95)
    ps += [0.99, 0.999, 0.99999, 1 - 1e-10, 1 - 2**-53]
    ps += sorted(random.random() for _ in range(60))
    ps += sorted(10 ** random.uniform(-300, -2) for _ in range(40))
    ps += [0.5 + s * 2.0**-k for k in (4, 10, 30, 52) for s in (1, -1)]
    for p in ps:
        add("qnorm", [p], [inverse_normal(p)], "1e-15")


def gamma_rows():
    shapes = [1e-5, 0.01, 0.1, 0.3, 0.5, 0.7, 0.999, 1.0, 1.0000001, 1.5, 2.0, 2.5, 5.0, 7.3, 10.0, 19.0, 19.5, 20.0, 20.5, 29.5, 30.0, up(30.0), 31.0]
    shapes += [50.5, 100.0, 317.25, 1000.0, 1e4, 1e5, up(1e5), 1e6, 1e9, 5e9]
    for a in shapes:
        xs = set()
        if a < 1:
            xs |= {1e-300, 1e-100, 1e-10, 1e-5, 0.001, 0.1, 0.3, 0.5, 0.9, 2.0, 3.3, 10.0, 50.0, 300.0} | set(beside(1.0, 1.1))
        elif a <= 100:
            of_mean = (1e-3, 0.1, 0.3, 0.5, 0.59, 0.7, 0.8, 0.9, 0.95, 0.99, 1.01, 1.05, 1.1, 1.25, 1.4, 1.6, 2.0, 3.0, 5.0, 10.0)
            xs |= {a * f for f in of_mean} | set(beside(a, 0.6 * a, 1.5 * a)) | (set(beside(31.0)) if 10 <= a <= 25 else set())
        if a > 1:
            s = math.sqrt(a)
            steps = (-30, -20, -10, -5, -3, -2, -1, -0.5, -0.1, -0.01, 0.01, 0.1, 0.5, 1, 2, 3, 5, 10, 20, 30)
            xs |= {a + k * s for k in steps if a + k * s > 0} | set(beside(a))
        if 100 < a <= 1e5:
            xs |= set(beside(0.6 * a, 1.5 * a)) | {0.5 * a, 1.7 * a, 2.0 * a}
        for x in sorted(xs):
            p, q = gamma_tails(a, x)
            v = min(p, q)
            if 0 < v < D("1e-290"):
                continue
            t = (1e-14 if a <= 1000 else 1e-13 if a <= 1e6 else 1e-12) + 4.5e-16 * abs(float(v.ln())) if v else 0
            add("gamma_inc", [a, x], [p, q], f"{1.5 * t:.2e}")


def beta_rows():
    sizes = [1e-5, 0.1, 0.2, 0.5, 0.9, 1.0, up(1.0), 1.5, 2.0, 3.0, 7.5, 15.5, 20.0, down(40.0), 40.0, 40.5, 100.0, 500.0, 2000.5, 1e5, 1e9]
    for a in sizes:
        for b in sizes:
            n = a + b
            mean, sd = a / n, math.sqrt(a * b / (n * n * (n + 1)))
            xs = {1e-10, 0.001, 0.05, 0.2, 0.3, 0.5, 0.7, 0.75, 0.95, 0.999, 0.7 / b, 1 - 0.7 / a, 0.996, 0.004}
            xs |= {mean + k * sd for k in (-8, -2, -0.5, 0, 0.5, 2, 8)}
            xs |= set(beside(0.3, 0.5, 0.7)) if min(a, b) <= 1.5 else set()
            xs |= set(beside(0.1)) if a <= 1 < b else set()
            for x in sorted(xs):
                if not 0 < x < 1 or (n > 1e6 and abs(x - mean) > 40 * sd):
                    continue
                try:
                    p, q = beta_tails(x, a, b)
                except OverflowError:
                    continue
                v = min(p, q)
                if v < D("1e-290"):
                    continue
                rounding = 4.5e-16 * abs(float(v.ln())) + 4.5e-16 * abs(a - n * x) + (1.2e-16 * b if x < 0.5 else 0)
                if 2e-14 + rounding > 1e-10:
                    continue
                # with a parameter under 1 the smaller one may be the complement of the other
                complement = 2e-15 / float(v) if min(a, b) <= 1 and v >= D("1e-6") else 0
                add("beta_inc", [x, a, b], [p, q], f"{1.5 * (2e-14 + rounding + complement):.2e}")


def large_beta_rows():
    """Parameters up to 1E32: x and 1 - x cannot both be exact, and beside the mean the continued fraction would not end."""
    tails = lambda x, a, b: (beta_tails if min(a, b) < 1000 else beta_tails_of_large)(x, a, b)
    sizes = [1.5, 40.0, 1e6, 1e9, 1e11, down(1e12), up(1e12), 1e13, 1e14, 3e14, 1e16, 1e18, 1e20, 1e27, 1e30, 1e32]
    for a in sizes:
        for b in sizes:
            if max(a, b) < 1e11:
                continue
            n = a + b
            sd = math.sqrt(a / n * (b / n) / n)
            for k in (-8, -2, -0.5, -0.15, -0.13, -0.01, 0, 0.01, 0.13, 0.15, 0.5, 2, 8):
                x = a / n + k * sd
                if not 0 < x < 1:
                    continue
                if abs(D(x) * (D(a) + D(b)) - D(a)) > 30 * D(sd) * (D(a) + D(b)):
                    continue
                p, q = tails(x, a, b)
                v = min(p, q)
                if v < D("1e-290"):
                    continue
                # what the normal distribution leaves out, and the rounding of the levels of the continued fraction: beside the mean some
                # sqrt(min(a, b)) of them
                low, far = min(a, b), abs(float(v.ln()))
                loss = (1 + far / 4) / low + 2e-13 if low > 1e12 else 2e-18 * math.sqrt(low)
                add("beta_inc", [x, a, b], [p, q], f"{1.5 * (2e-14 + 4.5e-16 * far + loss):.2e}")
    # x under the rounding of 1 - x, far from the mean
    for x, a, b in [(5e-17, 1.5, 1e18), (5e-17, 40.0, 1.5e18), (5e-17, 1.5, 5e16), (5e-17, 2.5, 1e17), (1e-17, 7.0, 3e17), (1e-17, 1e6, 9.99e22)]:
        add("beta_inc", [x, a, b], tails(x, a, b), "5e-14")


def far_beta_rows():
    """One parameter some 1E325 times the other, where their quotient is 0 in doubles; and x under the normal numbers."""
    for x, a, b in [(0.1, 1e-200, 1e125), (0.1, 1e-300, 1e25), (0.1, 1e-250, 1e75), (0.9, 1e-300, 1e30), (1e-300, 1e-120, 1e286), (1e-30, 1e-300, 1e30),
                    (1e-10, 1e-290, 1e34), (0.5, 1e-305, 1e20), (0.02, 1e-307, 5e3), (0.6, 1e-40, 2.5)]:
        # the upper tail is under the rounding of 1, and is 1 less the other: any number near it will do
        for args, (p, q) in [([x, a, b], beta_tails_of_tiny(x, 1 - D(x), a, b)), ([1 - x, b, a], beta_tails_of_tiny(1 - D(1 - x), 1 - x, a, b)[::-1])]:
            if args[0] < 1:
                add("beta_inc", args, [p, q], "1e-12" if D("1e-290") < p < q else "2")
    for x, a, b in [(1e-310, 1e-5, 2.0), (1e-320, 1e-5, 2.0), (1e-320, 1e-5, 0.1), (5e-324, 0.001, 0.01), (1e-315, 0.5, 100.0)]:
        p, q = beta_tails(x, a, b)
        add("beta_inc", [x, a, b], [p, q], f"{1.5 * (2e-14 + 2e-15 / float(min(p, q))) if q < p else 5e-13:.2e}")


def beside_mean_rows():
    """x where a - n*x is near 1 or -1: there the first level of the continued fraction is near 0, and its side changes."""
    for low in (1500.0, 578403.0, 1e8, 1e10, 3e11, down(1e12)):
        for ratio in (1.0, 3.7, 29605.0):
            a, b = low, low * ratio
            for off in (-1.001, -1, -0.999, 0, 1):
                x = float((D(a) - D(off)) / (D(a) + D(b)))
                for args in ([x, a, b], [1 - x, b, a]):
                    p, q = beta_tails_of_large(*args)
                    add("beta_inc", args, [p, q], f"{1.5 * (1e-14 + 2e-18 * math.sqrt(low)):.2e}")
    args = [3.377665756309801e-05, 999999999999.9999, 2.9605245026847456e16]
    add("beta_inc", args, beta_tails_of_large(*args), "1e-12")


def tiny_beta_rows():
    """One parameter so small that a tail of its size has no digits in 1 less the other one, on both sides of the limits between the forms."""
    points = [(0.15, 1e-6, 3.0), (0.15, 1e-10, 3.0), (0.10526315792497216, 3.2e-10, 7.5)]
    for a in (1e-25, 1e-12, 1e-8, 1e-5, 0.003, 0.05, 0.3, down(0.5)):
        for b in (1e-20, 1e-6, 0.01, 0.4, 0.9, 1.7, 3.0, 7.5, 40.0, 1000.5, 1e6):
            if a < b:
                xs = {1e-300, 1e-20, 0.001, 0.09, 0.11, 0.29, 0.31, 0.45} | set(beside(0.5)) | {v / b for v in beside(1.0) + [0.1, 0.8, 1.3, 5.0, 40.0]}
                points += [(x, a, b) for x in sorted(xs) if x <= up(0.5)]
    for x, a, b in points:
        far = 1 - x
        # (always from the side of x, where the series is short)
        for args, (p, q) in (([x, a, b], beta_tails(x, a, b)), ([far, b, a], beta_tails(1 - D(far), a, b)[::-1] if far < 1 else (0, 1))):
            v = min(p, q)
            if v >= D("1e-290"):
                add("beta_inc", args, [p, q], f"{1.5 * (4e-15 + 4.5e-16 * abs(float(v.ln()))):.2e}")


def hypergeometric_rows():
    for pop in (1, 2, 10, 40, 200, 1000, 5000):
        for n in sorted({0, 1, pop // 3, pop // 2, pop}):
            for m in sorted({0, 1, pop // 4, pop // 2, pop}):
                lo, hi, mid = max(0, n - pop + m), min(n, m), n * m // pop
                for x in sorted({lo, hi, mid, mid + 1, mid - 1, mid + 5, (lo + mid) // 2, lo - 1, hi + 1}):
                    if x < 0:
                        continue
                    density, cumulative = (decimal(f) for f in hypergeometric(x, n, m, pop))
                    if 0 < density < D("1e-290"):
                        continue
                    t = 5e-14 + 1.5e-15 * abs(math.log(float(density))) if density else 1e-15
                    add("hypergeometric", [str(x), str(n), str(m), str(pop)], [density, cumulative], f"{t:.2e}")


def main():
    random.seed(20261229)
    for part in (error_rows, inverse_normal_rows, gamma_rows, beta_rows, large_beta_rows, far_beta_rows, beside_mean_rows, tiny_beta_rows, hypergeometric_rows):
        before = len(rows)
        part()
        print(part.__name__, len(rows) - before)
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../tests/captures/numerics.tsv.gz")
    head = "# written by tools/numerics.py: function, arguments, exact values (a pair is the lower and the upper tail), relative tolerance\n"
    with open(out, "wb") as f, gzip.GzipFile(filename="", mode="wb", fileobj=f, mtime=0) as z:
        z.write((head + "\n".join(rows) + "\n").encode())


if __name__ == "__main__":
    main()
