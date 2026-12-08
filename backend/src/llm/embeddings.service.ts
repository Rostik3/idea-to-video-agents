import { Injectable } from '@nestjs/common';
import { pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';

/** Local sentence embeddings (all-MiniLM-L6-v2, 384 dims) - no extra API key needed. */
@Injectable()
export class EmbeddingsService {
  private extractor?: Promise<FeatureExtractionPipeline>;

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    this.extractor ??= pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { dtype: 'fp32' }) as Promise<FeatureExtractionPipeline>;
    const output = await (await this.extractor)(texts, { pooling: 'mean', normalize: true });
    return output.tolist() as number[][];
  }

  async embedOne(text: string) {
    return (await this.embed([text]))[0];
  }
}
