---
id: attention
slug: attention
locale: en
title: Attention
summary: How a model decides how much information to pull from each position, using weights computed from how well a query matches each key.
track: llm
order: 1
status: published
aliases: [ATTN, attention mechanism]
relations:
  - type: prerequisite
    target: dot-product
    reason: You need the dot product to compute the scores.
  - type: application
    target: transformer
    reason: The Transformer uses attention as its main layer for moving information between positions.
---

Attention answers one question: while processing a word, how much should the model draw on every other word?

## Overview {#overview}

Each position has three vectors: a query ($q$), a key ($k$) and a value ($v$). The match score is the [dot product](/en/lessons/dot-product/#definition) of $q$ and $k_i$, divided by $\sqrt{d_k}$, and softmax turns the scores into weights.

$$
\begin{gathered}
\alpha_i = \frac{\exp\left(q \cdot k_i / \sqrt{d_k}\right)}{\sum_{j} \exp\left(q \cdot k_j / \sqrt{d_k}\right)} \\
\text{output} = \sum_{i} \alpha_i v_i
\end{gathered}
$$

::visualization{id="attention-flow"}

## Weighted sum {#weighted-sum}

Once the weights are known, the output is the sum of the values scaled by those weights. This example uses a single number as each value so you can follow the arithmetic.

| Position | Value $x_i$ | Weight $w_i$ | Product $w_i x_i$ |
| -------- | ----------: | -----------: | ----------------: |
| 1        |           1 |          0.2 |               0.2 |
| 2        |           2 |          0.3 |               0.6 |
| 3        |           3 |          0.5 |               1.5 |

```python
x = [1, 2, 3]
w = [0.2, 0.3, 0.5]

output = sum(wi * xi for wi, xi in zip(w, x))
print(round(output, 4))  # 2.3
```

::visualization{id="weighted-sum"}

## Limits {#limits}

- The number of pairs to compute grows with the square of the text length.
- A high weight does not prove that the position caused the answer.
- Attention alone has no sense of word order, so position information has to be added.
