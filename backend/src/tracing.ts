// Must be imported before anything else so instrumentations can patch modules.
import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { trace, SpanStatusCode, type Span } from '@opentelemetry/api';

// Traces go to a local Jaeger in development. In production they're off unless an OTLP endpoint is configured.
const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:4318');

const sdk =
  endpoint && process.env.OTEL_SDK_DISABLED !== 'true'
    ? new NodeSDK({
        serviceName: 'imastudio-backend',
        traceExporter: new OTLPTraceExporter({
          url: `${endpoint}/v1/traces`,
        }),
        instrumentations: [
          getNodeAutoInstrumentations({
            '@opentelemetry/instrumentation-fs': { enabled: false },
            '@opentelemetry/instrumentation-dns': { enabled: false },
            '@opentelemetry/instrumentation-net': { enabled: false },
          }),
        ],
      })
    : null;
sdk?.start();

export const tracer = trace.getTracer('imastudio');

/** Run fn inside an active span; records exceptions and always ends the span. */
export async function withSpan<T>(
  name: string,
  attributes: Record<string, string | number | boolean>,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await fn(span);
    } catch (err) {
      span.recordException(err as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (err as Error).message });
      throw err;
    } finally {
      span.end();
    }
  });
}

export async function shutdownTracing() {
  await sdk?.shutdown().catch(() => undefined);
}
