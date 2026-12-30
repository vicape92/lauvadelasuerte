export const SHARE_TITLE = "La Uva de la Suerte";
export const SHARE_TEXT =
  "Te envío una uva de la suerte 🍇 Abre tu mensaje para 2027";

export interface CreatorFormState {
  message: string;
  to: string;
  from: string;
  material: number;
  theme: number;
  participate: boolean;
}

export interface CreatorFormDefaults {
  material: number;
  theme: number;
}

export interface NativeShareNavigator {
  share?: (data: ShareData) => Promise<void>;
}

export type NativeShareOutcome =
  | "shared"
  | "cancelled"
  | "unavailable"
  | "error";

export function isCreatorFormDirty(
  state: CreatorFormState,
  defaults: CreatorFormDefaults,
): boolean {
  return (
    state.message.length > 0 ||
    state.to.length > 0 ||
    state.from.length > 0 ||
    state.material !== defaults.material ||
    state.theme !== defaults.theme ||
    state.participate
  );
}

export function canUseNativeShare(nav?: NativeShareNavigator | null): boolean {
  return typeof nav?.share === "function";
}

export function createNativeSharePayload(url: string): ShareData {
  return {
    title: SHARE_TITLE,
    text: SHARE_TEXT,
    url,
  };
}

export async function invokeNativeShare(
  url: string,
  nav?: NativeShareNavigator | null,
): Promise<NativeShareOutcome> {
  if (!canUseNativeShare(nav) || !url) return "unavailable";
  try {
    await nav!.share!(createNativeSharePayload(url));
    return "shared";
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return "cancelled";
    }
    return "error";
  }
}
