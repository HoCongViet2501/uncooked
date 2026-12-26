import type { Locale } from "@repo/config";
import type { LocalizedText } from "./schema";

type Topic = { title: LocalizedText; details: readonly string[] };

/**
 * What a placement quiz covers when the user brings no material. Roadmap phases do not work here:
 * they describe steps ("try three models"), so weak areas would not name any knowledge.
 */
const TOPICS: Partial<Record<string, readonly Topic[]>> = {
  "dev-ai-oss": [
    {
      title: { vi: "Kiến trúc transformer", en: "Transformer architecture" },
      details: ["tokenization", "attention", "context length", "mixture of experts"],
    },
    {
      title: { vi: "Chạy mô hình bằng Python", en: "Running models with Python" },
      details: ["Hugging Face transformers", "generation parameters", "chat templates"],
    },
    {
      title: { vi: "Lượng tử hóa và suy luận cục bộ", en: "Quantization and local inference" },
      details: ["GGUF", "4-bit and 8-bit weights", "VRAM estimates", "KV cache"],
    },
    {
      title: { vi: "Tinh chỉnh mô hình", en: "Fine-tuning" },
      details: ["LoRA", "instruction tuning", "overfitting", "training data"],
    },
    {
      title: { vi: "Đánh giá mô hình", en: "Model evaluation" },
      details: ["model cards", "benchmarks", "data contamination", "licenses"],
    },
  ],
};

/** Topics of a playbook's own placement quiz; empty if it tests the user's material. */
export function placementTopics(
  slug: string,
  locale: Locale,
): { title: string; details: string[] }[] {
  return (TOPICS[slug] ?? []).map((t) => ({ title: t.title[locale], details: [...t.details] }));
}
