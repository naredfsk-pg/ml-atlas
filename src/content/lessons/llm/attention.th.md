---
id: attention
slug: attention
locale: th
title: กลไกความสนใจ
summary: วิธีให้โมเดลเลือกว่าจะดึงข้อมูลจากตำแหน่งใดมากน้อยเพียงใด โดยคิดน้ำหนักจากความเข้ากันของ Query กับ Key
track: llm
order: 1
status: published
aliases: [ATTN, แอตเทนชัน]
relations:
  - type: prerequisite
    target: dot-product
    reason: ต้องเข้าใจผลคูณจุดเพื่อคำนวณ score
  - type: application
    target: transformer
    reason: ทรานส์ฟอร์เมอร์ใช้ attention เป็นชั้นหลักในการส่งข้อมูลระหว่างตำแหน่ง
---

กลไกความสนใจ (attention) ตอบคำถามว่า เมื่อกำลังประมวลผลคำหนึ่ง ควรหยิบข้อมูลจากคำอื่นมาใช้มากน้อยเพียงใด

## ภาพรวม {#overview}

แต่ละตำแหน่งมีเวกเตอร์สามตัวคือ Query ($q$), Key ($k$) และ Value ($v$) คะแนนความเข้ากันมาจาก[ผลคูณจุด](/th/lessons/dot-product-th/#definition)ของ $q$ กับ $k_i$ แล้วหารด้วย $\sqrt{d_k}$ ก่อนแปลงเป็นน้ำหนักด้วย softmax

$$
\begin{gathered}
\alpha_i = \frac{\exp\left(q \cdot k_i / \sqrt{d_k}\right)}{\sum_{j} \exp\left(q \cdot k_j / \sqrt{d_k}\right)} \\
\text{output} = \sum_{i} \alpha_i v_i
\end{gathered}
$$

::visualization{id="attention-flow"}

## การรวมผลแบบถ่วงน้ำหนัก {#weighted-sum}

เมื่อได้น้ำหนักแล้ว ผลลัพธ์คือผลรวมของ Value ที่ถ่วงด้วยน้ำหนักนั้น ตัวอย่างนี้ใช้ Value เป็นตัวเลขตัวเดียวเพื่อให้คำนวณตามได้

| ตำแหน่ง | ค่า $x_i$ | น้ำหนัก $w_i$ | ผลคูณ $w_i x_i$ |
| ------- | --------: | ------------: | --------------: |
| 1       |         1 |           0.2 |             0.2 |
| 2       |         2 |           0.3 |             0.6 |
| 3       |         3 |           0.5 |             1.5 |

```python
x = [1, 2, 3]
w = [0.2, 0.3, 0.5]

output = sum(wi * xi for wi, xi in zip(w, x))
print(round(output, 4))  # 2.3
```

::visualization{id="weighted-sum"}

## ข้อจำกัด {#limits}

- จำนวนคู่ที่ต้องคำนวณโตตามกำลังสองของความยาวข้อความ
- น้ำหนักที่สูงไม่ได้พิสูจน์ว่าตำแหน่งนั้นเป็นสาเหตุของคำตอบ
- attention อย่างเดียวไม่รู้ลำดับของคำ จึงต้องมีข้อมูลตำแหน่งเพิ่ม
