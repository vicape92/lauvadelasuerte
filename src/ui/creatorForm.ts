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
  canShare?: (data?: ShareData) => boolean;
  userAgent?: string;
  userAgentData?: { mobile?: boolean };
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

function safeCanShare(
  nav: NativeShareNavigator | null | undefined,
  data: ShareData,
): boolean {
  if (typeof nav?.canShare !== "function") return false;
  try {
    return nav.canShare(data);
  } catch {
    return false;
  }
}

export function isMobileShareContext(
  nav?: NativeShareNavigator | null,
  matchMediaFn?: (query: string) => { matches: boolean },
): boolean {
  if (typeof nav?.userAgentData?.mobile === "boolean") {
    return nav.userAgentData.mobile;
  }
  if (matchMediaFn?.("(pointer: coarse)")?.matches) {
    return true;
  }
  const ua = nav?.userAgent ?? "";
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export function createCardWithLinkSharePayload(
  url: string,
  file: File,
  nav?: NativeShareNavigator | null,
): ShareData | undefined {
  if (!url || !canUseNativeShare(nav)) return undefined;
  const textWithLink = `${SHARE_TEXT}\n${url}`;
  const candidates: ShareData[] = [
    { files: [file], title: SHARE_TITLE, text: textWithLink },
    { files: [file], text: textWithLink },
    { files: [file], url },
  ];
  for (const candidate of candidates) {
    if (safeCanShare(nav, candidate)) return candidate;
  }
  return undefined;
}

export function canShareCardWithLinkProbe(
  url: string,
  nav?: NativeShareNavigator | null,
): boolean {
  if (!url || !canUseNativeShare(nav) || typeof File === "undefined") {
    return false;
  }
  try {
    const probe = new File([new Uint8Array(1)], "uva-2027-story.png", {
      type: "image/png",
    });
    return createCardWithLinkSharePayload(url, probe, nav) !== undefined;
  } catch {
    return false;
  }
}

export function createNativeSharePayload(
  url: string,
  file?: File,
  nav?: NativeShareNavigator | null,
): ShareData {
  if (file) {
    const withFile = createCardWithLinkSharePayload(url, file, nav);
    if (withFile) return withFile;
  }
  return {
    title: SHARE_TITLE,
    text: SHARE_TEXT,
    url,
  };
}

export async function invokeCardWithLinkShare(
  url: string,
  file: File | undefined,
  nav?: NativeShareNavigator | null,
): Promise<NativeShareOutcome> {
  if (!file || !url || !canUseNativeShare(nav)) return "unavailable";
  const payload = createCardWithLinkSharePayload(url, file, nav);
  if (!payload) return "unavailable";
  try {
    await nav!.share!(payload);
    return "shared";
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return "cancelled";
    }
    return "error";
  }
}

export async function invokeNativeShare(
  url: string,
  nav?: NativeShareNavigator | null,
  file?: File,
): Promise<NativeShareOutcome> {
  if (!canUseNativeShare(nav) || !url) return "unavailable";
  try {
    await nav!.share!(createNativeSharePayload(url, file, nav));
    return "shared";
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return "cancelled";
    }
    return "error";
  }
}
