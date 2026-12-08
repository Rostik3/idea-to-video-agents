export const toVector = (values: number[]) => `[${values.join(',')}]`;

export const cosine = (a: number[], b: number[]) => {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot; // embeddings are L2-normalised
};
