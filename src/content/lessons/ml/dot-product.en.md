---
id: dot-product
slug: dot-product
locale: en
title: Dot product
summary: Multiply two vectors position by position and add the results to get one number that says how closely they point the same way.
track: ml
order: 1
status: published
aliases: [inner product]
---

The dot product is a basic operation that shows up in almost every model, from linear regression to attention.

## Definition {#definition}

For vectors $a$ and $b$ with the same number of elements $n$:

$$
a \cdot b = \sum_{i=1}^{n} a_i b_i
$$

The result is a single number. A large positive value means the vectors point in similar directions, and zero means they are orthogonal.

## Example {#example}

With $a = (1, 2, 3)$ and $b = (4, 0, -1)$:

$$
a \cdot b = 1 \times 4 + 2 \times 0 + 3 \times (-1) = 1
$$
