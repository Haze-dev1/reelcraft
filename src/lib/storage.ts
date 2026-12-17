import type {
  ConversationRecord,
  CreativeRecipe,
  GenerationSettings,
  StoredAsset,
} from "@/types/chat";
import { DEFAULT_GENERATION_SETTINGS } from "@/lib/models";

const KEYS = {
  conversations: "reelcraft:conversations:v1",
  assets: "reelcraft:assets:v1",
  customRecipes: "reelcraft:recipes:v1",
  settings: "reelcraft:settings:v1",
} as const;

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadConversations(): ConversationRecord[] {
  return safeRead<ConversationRecord[]>(KEYS.conversations, []).sort(
    (a, b) => b.updatedAt - a.updatedAt,
  );
}

export function saveConversations(conversations: ConversationRecord[]): void {
  safeWrite(KEYS.conversations, conversations.slice(0, 40));
}

export function loadAssets(): StoredAsset[] {
  return safeRead<StoredAsset[]>(KEYS.assets, []).sort((a, b) => b.createdAt - a.createdAt);
}

export function saveAssets(assets: StoredAsset[]): void {
  safeWrite(KEYS.assets, assets.slice(0, 100));
}

export function loadCustomRecipes(): CreativeRecipe[] {
  return safeRead<CreativeRecipe[]>(KEYS.customRecipes, []);
}

export function saveCustomRecipes(recipes: CreativeRecipe[]): void {
  safeWrite(KEYS.customRecipes, recipes.slice(0, 30));
}

export function loadGenerationSettings(): GenerationSettings {
  const saved = safeRead<Partial<GenerationSettings>>(KEYS.settings, {});
  return {
    ...DEFAULT_GENERATION_SETTINGS,
    ...saved,
  };
}

export function saveGenerationSettings(settings: GenerationSettings): void {
  safeWrite(KEYS.settings, settings);
}
