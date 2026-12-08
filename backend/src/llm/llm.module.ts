import { Global, Module } from '@nestjs/common';
import { LlmService } from './llm.service.js';
import { EmbeddingsService } from './embeddings.service.js';

@Global()
@Module({ providers: [LlmService, EmbeddingsService], exports: [LlmService, EmbeddingsService] })
export class LlmModule {}
