/**
 * PROTOTYPE ONLY. What each made-up company shows on its Founder directory card, and which
 * made-up founders gave a photo (Preksha, 30 Nov 2026). Pure: no database, no dataset file.
 *
 * Kept here, by company name, and not in the dataset's CSV files: the dataset is shared with the
 * AI service test and stays as it is. Everything is made up (privacy rule 8): the logos and the
 * photos are drawn SVGs under `public/directory/` (abstract shapes with initials; illustrated
 * avatars, no real person), and every website is on the reserved `.example` domain.
 *
 * The cases, so the card can be seen full, partly filled and empty. "Listed" founders are the
 * ones the directory shows (`./plan.ts`, the consent table); a photo of a founder who is not
 * listed is seeded on purpose, to show it never reaches the directory.
 *
 * | Company              | Logo | Website | What it does | Photos                               |
 * | -------------------- | ---- | ------- | ------------ | ------------------------------------ |
 * | Ferrybill            | yes  | yes     | shown        | Leila Rahimi; Colm Byrne (not listed)|
 * | Claimsmith AI        | yes  | yes     | shown        | Kiran Desai                          |
 * | Ebbline Data         | yes  | yes     | shown        | Siobhan Walsh                        |
 * | Plinthly             | yes  | yes     | shown        | Ana Lund; not Theo Marchand          |
 * | Brinewater Acoustics | yes  | no      | hidden       | Desmond Achebe (not listed)          |
 * | Spatwell             | no   | yes     | shown        | none                                 |
 * | Grantwright          | yes  | yes     | hidden       | Leah Morin                           |
 * | Crewlight            | no   | no      | shown        | none                                 |
 * | Pebblepath Learning  | no profile row                | Grace Oduya                          |
 * | Loomstack            | no   | no      | hidden       | none (a row that chose nothing)      |
 * | Ember North          | no profile row                | none                                 |
 *
 * So Ferrybill, Claimsmith AI and Ebbline Data are full; Plinthly to Pebblepath Learning are
 * partly filled; Loomstack and Ember North show their name and founders only.
 */

import type { SeedDirectoryProfile, SeedFounderPhoto } from './types';

/** What one company chose, before it becomes rows. */
interface PlannedDirectoryCompany {
  /**
   * What the company shows. Left out: it has no profile row at all, which reads the same as a
   * row that chose nothing.
   */
  readonly shows?: {
    readonly logo: boolean;
    readonly website: string | null;
    readonly description: boolean;
  };
  /** The full names of the company's founders who gave a photo. */
  readonly photos?: readonly string[];
}

/** The directory cards of the made-up companies, by company name (`test-founders.csv`). */
const DIRECTORY_COMPANIES: Readonly<Record<string, PlannedDirectoryCompany>> = {
  Ferrybill: {
    shows: { logo: true, website: 'https://ferrybill.example', description: true },
    photos: ['Leila Rahimi', 'Colm Byrne'],
  },
  'Claimsmith AI': {
    shows: { logo: true, website: 'https://claimsmith.example', description: true },
    photos: ['Kiran Desai'],
  },
  'Ebbline Data': {
    shows: { logo: true, website: 'https://www.ebbline.example', description: true },
    photos: ['Siobhan Walsh'],
  },
  Plinthly: {
    shows: { logo: true, website: 'https://plinthly.example', description: true },
    photos: ['Ana Lund'],
  },
  'Brinewater Acoustics': {
    shows: { logo: true, website: null, description: false },
    photos: ['Desmond Achebe'],
  },
  Spatwell: {
    shows: { logo: false, website: 'https://spatwell.example', description: true },
  },
  Grantwright: {
    shows: { logo: true, website: 'https://grantwright.example', description: false },
    photos: ['Leah Morin'],
  },
  Crewlight: {
    shows: { logo: false, website: null, description: true },
  },
  'Pebblepath Learning': {
    photos: ['Grace Oduya'],
  },
  Loomstack: {
    shows: { logo: false, website: null, description: false },
  },
};

/** "Brinewater Acoustics" -> "brinewater-acoustics": the file name of a made-up picture. */
function fileSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** The rows of `os.company_directory_profiles` the seed writes: one per company that chose. */
export function planDirectoryProfiles(): SeedDirectoryProfile[] {
  return Object.entries(DIRECTORY_COMPANIES).flatMap(([companyName, planned]) =>
    planned.shows === undefined
      ? []
      : [
          {
            companyName,
            logoUrl: planned.shows.logo ? `/directory/logos/${fileSlug(companyName)}.svg` : null,
            websiteUrl: planned.shows.website,
            showsDescription: planned.shows.description,
          },
        ],
  );
}

/** The founders' photos the seed writes (`os.people.photo_url`), listed or not. */
export function planFounderPhotos(): SeedFounderPhoto[] {
  return Object.entries(DIRECTORY_COMPANIES).flatMap(([companyName, planned]) =>
    (planned.photos ?? []).map((fullName) => ({
      companyName,
      fullName,
      photoUrl: `/directory/photos/${fileSlug(fullName)}.svg`,
    })),
  );
}
