"""Small statistics helpers. None always means "not measured", never zero."""

import math
from collections.abc import Sequence

Series = Sequence[float | None]


def present(values: Series) -> list[float]:
    return [v for v in values if v is not None]


def mean(values: Series) -> float | None:
    found = present(values)
    return sum(found) / len(found) if found else None


def sd(values: Series) -> float | None:
    found = present(values)
    if len(found) < 2:
        return None
    middle = sum(found) / len(found)
    return math.sqrt(sum((v - middle) ** 2 for v in found) / (len(found) - 1))


def clamp(value: float, low: float = 0, high: float = 100) -> float:
    return max(low, min(high, value))


def ewma(values: Sequence[float], days: int) -> list[float]:
    """Exponentially weighted average with a time constant in days, starting from zero."""
    keep = math.exp(-1 / days)
    out: list[float] = []
    current = 0.0
    for value in values:
        current = current * keep + value * (1 - keep)
        out.append(current)
    return out


def detrend(values: Series, window: int = 28, minimum: int = 10) -> list[float | None]:
    """Subtract the mean of the preceding `window` days, leaving day-to-day variation."""
    out: list[float | None] = []
    for i, value in enumerate(values):
        before = present(values[max(0, i - window) : i])
        ok = value is not None and len(before) >= minimum
        out.append(value - sum(before) / len(before) if ok else None)
    return out


def ranks(values: Sequence[float]) -> list[float]:
    order = sorted(range(len(values)), key=values.__getitem__)
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def pearson(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) < 2:
        return 0.0
    ma, mb = sum(a) / len(a), sum(b) / len(b)
    va, vb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b)
    if va == 0 or vb == 0:
        return 0.0
    return sum((x - ma) * (y - mb) for x, y in zip(a, b, strict=True)) / math.sqrt(va * vb)


def spearman(a: Sequence[float], b: Sequence[float]) -> float:
    return pearson(ranks(a), ranks(b))


def p_value(rho: float, a: Sequence[float], b: Sequence[float]) -> float:
    """Two-sided p, with n shrunk for autocorrelation: consecutive days are not independent."""
    carry = pearson(a[:-1], a[1:]) * pearson(b[:-1], b[1:])
    n = len(a) * (1 - carry) / (1 + carry) if carry > 0 else len(a)
    if n <= 4:
        return 1.0
    z = math.atanh(clamp(rho, -0.999999, 0.999999)) * math.sqrt(n - 3)
    return math.erfc(abs(z) / math.sqrt(2))


def benjamini_hochberg(ps: Sequence[float], rate: float) -> list[bool]:
    """Which results survive when testing many pairs, at the given false-discovery rate."""
    order = sorted(range(len(ps)), key=ps.__getitem__)
    cutoff = 0
    for position, index in enumerate(order, 1):
        if ps[index] <= rate * position / len(ps):
            cutoff = position
    passed = set(order[:cutoff])
    return [i in passed for i in range(len(ps))]
