/**
 * Names that are also everyday words (F2, layer 1; ASSUMPTIONS C4; spec 05 D2 step 2).
 *
 * The "mixed" rule treats a known name in one of two ways. A name that is NOT an everyday word
 * ("Tariq", "Plinthly") is taken out however it is typed. A name that IS also an everyday word
 * ("May", "Will", "Grace", "Relay") is taken out only when it has its capital and is not the
 * first word of a sentence, so "We may lose two pilots" is left alone.
 *
 * Not in the drafts: how "everyday word" is decided. Spec 05 D2 gives four examples and no list
 * (G10). The position taken here is a list kept by hand, in four groups: given names that are
 * words, surnames that are words, words a company is often named with, and short everyday words
 * that are also names. A name that is not on the list is treated as a name in every spelling.
 * So a gap in the list errs towards taking a word out (a founder at a company called "Trellis"
 * would see "trellis" replaced too), never towards leaving a name in. Add a word here when that
 * happens.
 *
 * Plain data and one pure function.
 */

/** Given names that are also everyday words. */
const GIVEN_NAMES = `
  ace amber angel april art august autumn basil bay bill bob bud buddy candy carol chance charity
  chase chip christian chuck clay cliff crystal daisy dale dawn dean destiny dot drew duke
  earl eve faith fern flora frank gene ginger glen grace guy harmony harry hazel heath heather
  holly honey hope hunter iris ivy jack jade jay jewel joy june junior kit kitty
  lance laurel lily mark mason max may melody mercy miles misty nick olive pat patience
  pearl peg penny pepper piper prince prudence rain ray rich rob robin rock rose rosemary ruby
  rusty sage sandy skip sky star sterling sue summer sunny tip victor violet wade
  will willow winter
`;

/** Surnames that are also everyday words. */
const SURNAMES = `
  abbot archer baker bank banks barber barn bass bean bear bell berry best bishop black bliss
  blue bond booth bridge bright brook brooks brown bull burns bush butcher butler carpenter
  case cash castle church coats cook crane cross day dove
  english farmer field fields fish fisher ford forest foster fox french frost gale gallant
  gardener gold good grant gray green grey hall hardy hawk head hill hunt house judge keen king
  knight lake lamb lane law little long lord love major marsh marshal mill miller mills moon
  noble north page park parks pierce pike pond pool pope porter potter power powers price
  quick reed rice rich rider rivers root sharp shepherd short silver singer small smart smith
  snow south spring steel stern stone storm street strong swan sweet swift tailor temple
  thorn tower walker wall ward waters weaver well wells west white wise wolf wood
  woods young
`;

/** Everyday words a company is often named with. */
const COMPANY_WORDS = `
  anchor apple arc atlas basecamp beacon bloom bolt box buffer canvas circle compass copper
  current dash drift echo ember forge front gap harbor harbour harvest haven hive horizon
  journey keel kite ladder lantern launch ledger lighthouse link loom loop mint notion orbit
  path pilot pivot pulse quest rally ramp relay ripple scout segment shell signal sketch slack
  snap spark sprout square stripe summit switch target thread tide toast trail twist vault wave
  zest zoom
`;

/**
 * Short everyday words that are also a given name or a surname ("An", "Van", "Do", "He", "Dev").
 * They matter most: left off the list, a founder or teammate with such a name would have every
 * "an", "to" or "he" of a blocker replaced, on the way out and on the card (spec 05 A4.8, and
 * its example of the damage to avoid: "We [name] lose two pilots").
 */
const SHORT_WORDS = `
  an be can dev do fan go he in low mac man me my no norm on or pan ram so son song story sun
  to trip van woo
`;

const EVERYDAY_WORDS: ReadonlySet<string> = new Set(
  `${GIVEN_NAMES} ${SURNAMES} ${COMPANY_WORDS} ${SHORT_WORDS}`
    .split(/\s+/)
    .filter((word) => word !== ''),
);

/**
 * C4: is this single word, which the OS holds as a name, also an everyday word.
 *
 * @param word one word of a name, in any capitalisation. A name of several words is never an
 *   everyday word as a whole.
 */
export function isEverydayWord(word: string): boolean {
  return EVERYDAY_WORDS.has(word.toLowerCase());
}
