//! Polynomials.

/// `c[0] + c[1]·x + c[2]·x² + …` by Horner's rule, from the last coefficient down; 0 for no coefficients.
#[must_use]
pub fn horner(x: f64, c: &[f64]) -> f64 {
    let Some((&last, rest)) = c.split_last() else { return 0.0 };
    let mut sum = last;
    for &k in rest.iter().rev() {
        sum = k + x * sum;
    }
    sum
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lowest_power_first() {
        assert_eq!(horner(3.0, &[]), 0.0);
        assert_eq!(horner(3.0, &[7.0]), 7.0);
        assert_eq!(horner(3.0, &[1.0, 2.0, 5.0]), 52.0);
    }
}
