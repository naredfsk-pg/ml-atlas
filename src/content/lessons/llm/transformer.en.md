---
id: transformer
slug: transformer
locale: en
title: Transformer
summary: An architecture that stacks attention layers with feed-forward layers, and the base of most current language models.
track: llm
order: 2
status: published
relations:
  - type: prerequisite
    target: attention
    reason: Every Transformer block is built around attention.
  - type: related
    target: dot-product
    reason: The attention scores in every layer are dot products.
---

## Overview {#overview}

A Transformer is a stack of blocks. Each block has two parts:

1. Self-attention lets every position exchange information.
2. A feed-forward network processes each position on its own.

Both parts use residual connections and layer normalization, which make very deep models trainable.
