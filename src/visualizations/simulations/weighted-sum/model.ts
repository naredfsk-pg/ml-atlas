import type { LocalizedText } from '../../../contracts/core.ts';
import type { SimulationInput, SimulationModel, SimulationValue } from '../../simulation.ts';

export const INDEXES = [1, 2, 3] as const;
export type Index = (typeof INDEXES)[number];
export type Key = `x${Index}` | `w${Index}`;

export const ROW_LABELS = {
  x: { th: 'ค่า x', en: 'Value x' },
  w: { th: 'น้ำหนัก w', en: 'Weight w' },
  p: { th: 'ผลคูณ p = w × x', en: 'Product p = w × x' },
  output: { th: 'ผลลัพธ์', en: 'Output' },
} as const satisfies Record<string, LocalizedText>;

export const TABLE_LABEL: LocalizedText = { th: 'ตารางคำนวณ', en: 'Calculation table' };
export const INPUT_HINT: LocalizedText = {
  th: 'ปรับค่า x และน้ำหนัก w แล้วกดถัดไปหรือเล่น',
  en: 'Adjust x and w, then press Next or Play.',
};

const input = (row: 'x' | 'w', index: Index, defaultValue: number): SimulationInput<Key> => ({
  key: `${row}${index}`,
  label: {
    th: `${row === 'x' ? 'ค่า' : 'น้ำหนัก'} ${row}${index}`,
    en: `${row === 'x' ? 'Value' : 'Weight'} ${row}${index}`,
  },
  defaultValue,
  min: -100,
  max: 100,
  step: 0.1,
});

export const weightedSum: SimulationModel<Key> = {
  inputs: [input('x', 1, 1), input('x', 2, 2), input('x', 3, 3), input('w', 1, 0.2), input('w', 2, 0.3), input('w', 3, 0.5)],
  compute(params) {
    const products: SimulationValue[] = INDEXES.map((index) => ({
      key: `p${index}`,
      label: { th: `ผลคูณ p${index}`, en: `Product p${index}` },
      value: params[`w${index}`] * params[`x${index}`],
    }));
    const output: SimulationValue = {
      key: 'output',
      label: ROW_LABELS.output,
      value: products.reduce((sum, product) => sum + product.value, 0),
    };
    return [
      { id: 'inputs', name: { th: 'ค่าขาเข้า', en: 'Inputs' }, values: [] },
      { id: 'multiply', name: { th: 'คูณน้ำหนัก', en: 'Multiply' }, values: products },
      { id: 'sum', name: { th: 'รวมผล', en: 'Sum' }, values: [...products, output] },
    ];
  },
};
