/**
 * Downloads the local embeddings model into the image at build time, so a fresh container doesn't fetch it
 * from Hugging Face on its first knowledge-base query (and a restart doesn't fetch it again).
 */
import { EmbeddingsService } from '../llm/embeddings.service.js';

const [vector] = await new EmbeddingsService().embed(['warm up']);
console.log(`embeddings model ready (${vector.length} dimensions)`);
