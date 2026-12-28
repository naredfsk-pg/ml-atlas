// Pure data: imported by validation and, through Node's type stripping, by the Markdown plugin.
import type { LocalizedText } from '../contracts/core.ts';

interface BaseMeta {
  id: string;
  label: LocalizedText;
  description: LocalizedText;
}

export interface DiagramHotspot {
  id: string;
  label: LocalizedText;
  detail: LocalizedText;
  /** x, y, width, height are percentages of the SVG frame. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export type VisualizationMeta =
  | (BaseMeta & {
      kind: 'diagram';
      src: string;
      /** Intrinsic size of the SVG, so the browser reserves space before it loads. */
      width?: number;
      height?: number;
      /** The smallest text in the SVG, in its own units: what decides when it is too small to read. */
      labelSize?: number;
      hotspots: readonly DiagramHotspot[];
    })
  | (BaseMeta & { kind: 'simulation' });

export const visualizations: Readonly<Record<string, VisualizationMeta>> = {
  'attention-flow': {
    id: 'attention-flow',
    kind: 'diagram',
    src: '/diagrams/attention-flow.svg',
    width: 800,
    height: 420,
    labelSize: 24,
    label: { th: 'แผนภาพการไหลของ attention', en: 'Attention data flow' },
    description: {
      th: 'Query จับคู่กับ Key เพื่อหาคะแนน แปลงคะแนนเป็นน้ำหนักด้วย softmax แล้วใช้น้ำหนักนั้นรวม Value เป็นผลลัพธ์',
      en: 'The query is matched against each key to get scores, softmax turns the scores into weights, and the weights combine the values into the output.',
    },
    hotspots: [
      {
        id: 'query',
        label: { th: 'Query', en: 'Query' },
        detail: {
          th: 'เวกเตอร์ที่แทนสิ่งที่ตำแหน่งปัจจุบันกำลังมองหา',
          en: 'A vector describing what the current position is looking for.',
        },
        x: 4,
        y: 9.52,
        width: 20,
        height: 19.05,
      },
      {
        id: 'key',
        label: { th: 'Key', en: 'Key' },
        detail: {
          th: 'เวกเตอร์ป้ายกำกับของแต่ละตำแหน่ง ใช้เทียบกับ Query',
          en: 'A label vector for each position, compared with the query.',
        },
        x: 4,
        y: 40.48,
        width: 20,
        height: 19.05,
      },
      {
        id: 'value',
        label: { th: 'Value', en: 'Value' },
        detail: {
          th: 'เนื้อหาของแต่ละตำแหน่งที่จะถูกรวมตามน้ำหนัก',
          en: 'The content of each position, mixed according to the weights.',
        },
        x: 4,
        y: 71.43,
        width: 20,
        height: 19.05,
      },
      {
        id: 'score',
        label: { th: 'score', en: 'score' },
        detail: {
          th: 'ผลคูณจุดของ Query กับ Key แต่ละตัว ยิ่งสูงแปลว่ายิ่งตรงกัน',
          en: 'The dot product of the query with each key. The higher it is, the closer the match.',
        },
        x: 33.75,
        y: 25,
        width: 17.5,
        height: 19.05,
      },
      {
        id: 'softmax',
        label: { th: 'softmax', en: 'softmax' },
        detail: {
          th: 'แปลงคะแนนทั้งหมดเป็นน้ำหนักที่ไม่ติดลบและรวมกันได้ 1',
          en: 'Turns all the scores into weights that are never negative and add up to 1.',
        },
        x: 58.75,
        y: 25,
        width: 17.5,
        height: 19.05,
      },
      {
        id: 'sum',
        label: { th: 'ผลรวม Σ', en: 'Sum Σ' },
        detail: {
          th: 'คูณ Value แต่ละตัวด้วยน้ำหนักของมัน แล้วรวมเข้าด้วยกัน',
          en: 'Multiplies each value by its weight and adds the results together.',
        },
        x: 58.75,
        y: 71.43,
        width: 17.5,
        height: 19.05,
      },
      {
        id: 'output',
        label: { th: 'output', en: 'output' },
        detail: {
          th: 'ผลลัพธ์ของตำแหน่งปัจจุบัน คือ Value ที่ผสมกันตามความเกี่ยวข้อง',
          en: 'The result for the current position: the values mixed according to how relevant each one is.',
        },
        x: 82.5,
        y: 71.43,
        width: 15,
        height: 19.05,
      },
    ],
  },
  'weighted-sum': {
    id: 'weighted-sum',
    kind: 'simulation',
    label: { th: 'การรวมผลแบบถ่วงน้ำหนัก', en: 'Weighted sum' },
    description: {
      th: 'คูณค่าแต่ละตัวด้วยน้ำหนักของมัน แล้วรวมผลคูณทั้งหมดเป็นค่าเดียว',
      en: 'Multiply each value by its weight, then add the products into a single number.',
    },
  },
};
