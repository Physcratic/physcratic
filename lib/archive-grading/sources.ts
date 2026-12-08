import "server-only";
import type { ArchiveKeyPart } from "./definitions";
import { keys01 } from "./source-01";
import { keys02 } from "./source-02";
import { keys03 } from "./source-03";
import { keys04 } from "./source-04";
import { keys05 } from "./source-05";
import { keys06 } from "./source-06";
import { keys07 } from "./source-07";
import { keys08 } from "./source-08";
import { keys09 } from "./source-09";
import { keys10 } from "./source-10";
import { keys11 } from "./source-11";
import { keys12 } from "./source-12";

// The grading keys for every Arena seed file, matching lib/arena/sources.ts one to one. Add the next file's keys
// below keys12. Ids are unique across files, so a later file never replaces an existing key.
export const arenaKeySources: readonly Readonly<Record<string, ArchiveKeyPart[]>>[] = [keys01, keys02, keys03, keys04, keys05, keys06, keys07, keys08, keys09, keys10, keys11, keys12];

/** Every Arena grading key by problem id. */
export const arenaKeys: Readonly<Record<string, ArchiveKeyPart[]>> = Object.assign({}, ...arenaKeySources);
