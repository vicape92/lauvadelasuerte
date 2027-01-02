import { amor } from "./amor";
import { brindis } from "./brindis";
import { campanadas } from "./campanadas";
import { cotillon } from "./cotillon";
import { diadema } from "./diadema";
import { fuegos } from "./fuegos";
import { lavanda } from "./lavanda";
import { nieve } from "./nieve";
import type { World } from "./types";

/** Mismo orden que THEMES. */
export const WORLDS: readonly World[] = [
  lavanda,
  brindis,
  campanadas,
  cotillon,
  diadema,
  fuegos,
  nieve,
  amor,
];
