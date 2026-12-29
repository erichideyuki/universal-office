"""Prints the rows of the table EXACT of stirling.rs: python -I stirling.py

S(z) = ln Gamma(z+1) - ln(sqrt(2 pi z) (z/e)^z) (DLMF 5.11.1) for z = 1/2, 1, 3/2, ..., 15, in decimal arithmetic of 70 digits from
the exact values of the gamma function: Gamma(k+1) = k! and Gamma(k+1/2) = (1/2)(3/2)...(k-1/2) sqrt(pi). Each value is checked
against Stirling's own series and written to 50 digits in a comment, beside the nearest double.
"""

from decimal import Decimal, getcontext
from fractions import Fraction

getcontext().prec = 70


def arctan_of_inverse(k):
    """arctan(1/k), by its power series."""
    term, total, n = Decimal(1) / k, Decimal(0), 0
    while abs(term) > Decimal(10) ** -75:
        total += term / (2 * n + 1) * (-1) ** n
        term /= k * k
        n += 1
    return total


PI = 4 * (4 * arctan_of_inverse(5) - arctan_of_inverse(239))  # Machin, 1706


def ln_factorial(z):
    """ln Gamma(z+1) for a z that is a multiple of 1/2."""
    product, factor = Decimal(1), z
    while factor > 0:
        product *= factor
        factor -= 1
    if factor != 0:  # stopped at -1/2: Gamma(1/2) is left
        product *= PI.sqrt()
    return product.ln()


def stirling_error(z):
    return ln_factorial(z) - ((2 * PI * z).ln() / 2 + z * z.ln() - z)


def bernoulli(count):
    """B_0, B_1, ... B_(count-1), exact."""
    found = []
    for n in range(count):
        total, binomial = Fraction(0), 1  # sum over k < n of C(n+1, k) B_k
        for k in range(n):
            total += binomial * found[k]
            binomial = binomial * (n + 1 - k) // (k + 1)
        found.append(Fraction(1) if n == 0 else -total / (n + 1))
    return found


def by_series(z):
    """The same from the asymptotic series at z + 40, brought down by S(z) = S(z+1) + (z + 1/2) ln(1 + 1/z) - 1."""
    total, top = Decimal(0), z + 40
    for k in range(40):
        at = z + k
        total += (at + Decimal(1) / 2) * (1 + 1 / at).ln() - 1
    numbers = bernoulli(62)
    for k in range(1, 31):
        c = numbers[2 * k] / (2 * k * (2 * k - 1))
        total += Decimal(c.numerator) / c.denominator / top ** (2 * k - 1)
    return total


def grouped(x):
    """The shortest text of a double, its decimals in groups of three as in the other tables."""
    whole, decimals = repr(x).split(".")
    return whole + "." + "_".join(decimals[i : i + 3] for i in range(0, len(decimals), 3))


for i in range(1, 31):
    z = Decimal(i) / 2
    s = stirling_error(z)
    assert abs(s - by_series(z)) < Decimal(10) ** -52, z
    print(f"    {grouped(float(s))}, // {z}: {s:.50f}")
