import type { ArenaSeed } from "../arena-schema";
import { source01 } from "./source-01";
import { source02 } from "./source-02";
import { source03 } from "./source-03";
import { source04 } from "./source-04";
import { source05 } from "./source-05";
import { source06 } from "./source-06";
import { source07 } from "./source-07";
import { source08 } from "./source-08";
import { source09 } from "./source-09";
import { source10 } from "./source-10";
import { source11 } from "./source-11";
import { source12 } from "./source-12";

// Every Arena seed file, in catalogue order. The build, the grading catalogue and the tests read this list, so a new
// batch is one import and one entry here. Add the next file below source12, and its grading keys to
// lib/archive-grading/sources.ts. Never reorder or remove an entry, because the order is the catalogue order.
export const arenaSources: readonly (readonly ArenaSeed[])[] = [source01, source02, source03, source04, source05, source06, source07, source08, source09, source10, source11, source12];

/** Every Arena seed, in catalogue order. */
export const arenaSeeds: readonly ArenaSeed[] = arenaSources.flat();
