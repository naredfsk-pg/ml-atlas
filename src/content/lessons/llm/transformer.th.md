---
id: transformer
slug: transformer
locale: th
title: ทรานส์ฟอร์เมอร์
summary: สถาปัตยกรรมที่เรียงชั้น attention สลับกับชั้น feed-forward เป็นฐานของโมเดลภาษาส่วนใหญ่ในปัจจุบัน
track: llm
order: 2
status: published
relations:
  - type: prerequisite
    target: attention
    reason: ทุกบล็อกของทรานส์ฟอร์เมอร์สร้างจาก attention
  - type: related
    target: dot-product
    reason: คะแนน attention ในทุกชั้นคำนวณด้วยผลคูณจุด
---

## ภาพรวม {#overview}

ทรานส์ฟอร์เมอร์ (Transformer) ประกอบด้วยบล็อกที่ซ้อนกันหลายชั้น แต่ละบล็อกมีสองส่วน

1. Self-attention ให้ทุกตำแหน่งแลกเปลี่ยนข้อมูลกัน
2. Feed-forward network ประมวลผลแต่ละตำแหน่งแยกจากกัน

ทั้งสองส่วนมี residual connection และ layer normalization ช่วยให้ฝึกโมเดลที่ลึกมากได้
