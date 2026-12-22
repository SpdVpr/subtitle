import {obsoleteImport, removedRelease, publicRelease, unavailableSourcePage} from './subtitle-availability.mjs'
export type CatalogMediaType = 'movie' | 'tv'

export interface CatalogSeed {
  slug: string
  title: string
  year: number
  type: CatalogMediaType
  imdbId: number
  tmdbId?: number
  popularity: number
  seriesSlug?: string
  season?: number
  episode?: number
  episodeTitle?: string
  episodeImdbId?: number
  description: string
}

export interface CatalogSubtitle {
  id: string
  fileIds: number[]
  season?: number
  episode?: number
  language: string
  release: string
  fps: number | null
  trusted: boolean
  hearingImpaired: boolean
  aiTranslated: boolean
  machineTranslated: boolean
  downloadCount: number
  publicId?: string
  sourceUrl: string
  uploadDate: string | null
}

export interface CatalogResult {
  media: CatalogSeed
  subtitles: CatalogSubtitle[]
  total: number
  languageCounts: Record<string, number>
  /** OpenSubtitles language codes seen in the current samples, most frequent first. */
  sampledLanguages: string[]
  fetched: boolean
}

export const catalogLanguages = [
  { code: 'en', slug: 'english', name: 'English', csName: 'angličtině' },
  { code: 'es', slug: 'spanish', name: 'Spanish', csName: 'španělštině' },
  { code: 'id', slug: 'indonesian', name: 'Indonesian', csName: 'indonéštině' },
  { code: 'tl', slug: 'tagalog', name: 'Tagalog', csName: 'tagalogu' },
  { code: 'hi', slug: 'hindi', name: 'Hindi', csName: 'hindštině' },
  { code: 'ar', slug: 'arabic', name: 'Arabic', csName: 'arabštině' },
  { code: 'cs', slug: 'czech', name: 'Czech', csName: 'češtině' },
  { code: 'fr', slug: 'french', name: 'French', csName: 'francouzštině' },
  { code: 'pt', slug: 'portuguese', name: 'Portuguese', csName: 'portugalštině' },
  { code: 'nl', slug: 'dutch', name: 'Dutch', csName: 'nizozemštině' },
  { code: 'de', slug: 'german', name: 'German', csName: 'němčině' },
  { code: 'sv', slug: 'swedish', name: 'Swedish', csName: 'švédštině' },
  { code: 'it', slug: 'italian', name: 'Italian', csName: 'italštině' },
  { code: 'ta', slug: 'tamil', name: 'Tamil', csName: 'tamilštině' },
] as const

export const catalogSeeds: CatalogSeed[] = [
  { slug: 'gladiator-2000', title: 'Gladiator', year: 2000, type: 'movie', imdbId: 172495, tmdbId: 98, popularity: 100, description: 'Ridley Scott historical epic starring Russell Crowe.' },
  { slug: 'the-godfather-1972', title: 'The Godfather', year: 1972, type: 'movie', imdbId: 68646, tmdbId: 238, popularity: 98, description: 'Crime drama directed by Francis Ford Coppola.' },
  { slug: 'inception-2010', title: 'Inception', year: 2010, type: 'movie', imdbId: 1375666, tmdbId: 27205, popularity: 97, description: 'Christopher Nolan science-fiction thriller about layered dreams.' },
  { slug: 'interstellar-2014', title: 'Interstellar', year: 2014, type: 'movie', imdbId: 816692, tmdbId: 157336, popularity: 96, description: 'Science-fiction drama about an interstellar mission.' },
  { slug: 'parasite-2019', title: 'Parasite', year: 2019, type: 'movie', imdbId: 6751668, tmdbId: 496243, popularity: 94, description: 'Bong Joon Ho thriller about two families in Seoul.' },
  { slug: 'the-dark-knight-2008', title: 'The Dark Knight', year: 2008, type: 'movie', imdbId: 468569, tmdbId: 155, popularity: 95, description: 'Superhero crime drama directed by Christopher Nolan.' },
  { slug: 'the-matrix-1999', title: 'The Matrix', year: 1999, type: 'movie', imdbId: 133093, tmdbId: 603, popularity: 93, description: 'Science-fiction action film directed by the Wachowskis.' },
  { slug: 'pulp-fiction-1994', title: 'Pulp Fiction', year: 1994, type: 'movie', imdbId: 110912, tmdbId: 680, popularity: 91, description: 'Interwoven crime film written and directed by Quentin Tarantino.' },
  { slug: 'fight-club-1999', title: 'Fight Club', year: 1999, type: 'movie', imdbId: 137523, tmdbId: 550, popularity: 90, description: 'David Fincher drama adapted from the novel by Chuck Palahniuk.' },
  { slug: 'the-shawshank-redemption-1994', title: 'The Shawshank Redemption', year: 1994, type: 'movie', imdbId: 111161, tmdbId: 278, popularity: 92, description: 'Prison drama directed by Frank Darabont.' },
  { slug: 'the-lord-of-the-rings-the-fellowship-of-the-ring-2001', title: 'The Lord of the Rings: The Fellowship of the Ring', year: 2001, type: 'movie', imdbId: 120737, tmdbId: 120, popularity: 94, description: 'First film in Peter Jackson’s Lord of the Rings trilogy.' },
  { slug: 'titanic-1997', title: 'Titanic', year: 1997, type: 'movie', imdbId: 120338, tmdbId: 597, popularity: 91, description: 'James Cameron romance and disaster film set aboard Titanic.' },
  { slug: 'avengers-endgame-2019', title: 'Avengers: Endgame', year: 2019, type: 'movie', imdbId: 4154796, tmdbId: 299534, popularity: 90, description: 'Marvel Studios ensemble superhero film.' },
  { slug: 'dune-2021', title: 'Dune', year: 2021, type: 'movie', imdbId: 1160419, tmdbId: 438631, popularity: 89, description: 'Denis Villeneuve adaptation of Frank Herbert’s science-fiction novel.' },
  { slug: 'oppenheimer-2023', title: 'Oppenheimer', year: 2023, type: 'movie', imdbId: 15398776, tmdbId: 872585, popularity: 88, description: 'Christopher Nolan biographical drama about J. Robert Oppenheimer.' },
  { slug: 'south-park-bigger-longer-uncut-1999', title: 'South Park: Bigger, Longer & Uncut', year: 1999, type: 'movie', imdbId: 158983, tmdbId: 9473, popularity: 82, description: 'Animated musical comedy based on the South Park television series.' },
  { slug: 'the-godfather-part-ii-1974', title: 'The Godfather Part II', year: 1974, type: 'movie', imdbId: 71562, tmdbId: 240, popularity: 97, description: 'Francis Ford Coppola’s crime epic follows Michael Corleone while tracing Vito Corleone’s rise.' },
  { slug: 'the-lord-of-the-rings-the-two-towers-2002', title: 'The Lord of the Rings: The Two Towers', year: 2002, type: 'movie', imdbId: 167261, tmdbId: 121, popularity: 96, description: 'The second film in Peter Jackson’s Lord of the Rings trilogy.' },
  { slug: 'the-lord-of-the-rings-the-return-of-the-king-2003', title: 'The Lord of the Rings: The Return of the King', year: 2003, type: 'movie', imdbId: 167260, tmdbId: 122, popularity: 97, description: 'The concluding film in Peter Jackson’s Lord of the Rings trilogy.' },
  { slug: 'dune-part-two-2024', title: 'Dune: Part Two', year: 2024, type: 'movie', imdbId: 15239678, tmdbId: 693134, popularity: 96, description: 'Denis Villeneuve’s continuation of Paul Atreides’ journey on Arrakis.' },
  { slug: 'forrest-gump-1994', title: 'Forrest Gump', year: 1994, type: 'movie', imdbId: 109830, tmdbId: 13, popularity: 96, description: 'Robert Zemeckis drama following one man through decades of American history.' },
  { slug: 'se7en-1995', title: 'Se7en', year: 1995, type: 'movie', imdbId: 114369, tmdbId: 807, popularity: 95, description: 'David Fincher crime thriller about detectives pursuing a serial killer.' },
  { slug: 'the-silence-of-the-lambs-1991', title: 'The Silence of the Lambs', year: 1991, type: 'movie', imdbId: 102926, tmdbId: 274, popularity: 94, description: 'Psychological thriller centered on Clarice Starling and Hannibal Lecter.' },
  { slug: 'saving-private-ryan-1998', title: 'Saving Private Ryan', year: 1998, type: 'movie', imdbId: 120815, tmdbId: 857, popularity: 94, description: 'Steven Spielberg war drama following a squad sent behind enemy lines.' },
  { slug: 'the-green-mile-1999', title: 'The Green Mile', year: 1999, type: 'movie', imdbId: 120689, tmdbId: 497, popularity: 94, description: 'Supernatural prison drama adapted from the novel by Stephen King.' },
  { slug: 'terminator-2-judgment-day-1991', title: 'Terminator 2: Judgment Day', year: 1991, type: 'movie', imdbId: 103064, tmdbId: 280, popularity: 95, description: 'James Cameron science-fiction action sequel starring Arnold Schwarzenegger.' },
  { slug: 'back-to-the-future-1985', title: 'Back to the Future', year: 1985, type: 'movie', imdbId: 88763, tmdbId: 105, popularity: 93, description: 'Time-travel adventure directed by Robert Zemeckis.' },
  { slug: 'goodfellas-1990', title: 'Goodfellas', year: 1990, type: 'movie', imdbId: 99685, tmdbId: 769, popularity: 93, description: 'Martin Scorsese crime drama chronicling life inside the mob.' },
  { slug: 'whiplash-2014', title: 'Whiplash', year: 2014, type: 'movie', imdbId: 2582802, tmdbId: 244786, popularity: 92, description: 'Intense drama about a jazz drummer and his demanding instructor.' },
  { slug: 'joker-2019', title: 'Joker', year: 2019, type: 'movie', imdbId: 7286456, tmdbId: 475557, popularity: 96, description: 'Psychological crime drama starring Joaquin Phoenix as Arthur Fleck.' },
  { slug: 'the-batman-2022', title: 'The Batman', year: 2022, type: 'movie', imdbId: 1877830, tmdbId: 414906, popularity: 95, description: 'Matt Reeves detective thriller starring Robert Pattinson as Batman.' },
  { slug: 'spider-man-no-way-home-2021', title: 'Spider-Man: No Way Home', year: 2021, type: 'movie', imdbId: 10872600, tmdbId: 634649, popularity: 95, description: 'Marvel multiverse adventure starring Tom Holland as Spider-Man.' },
  { slug: 'top-gun-maverick-2022', title: 'Top Gun: Maverick', year: 2022, type: 'movie', imdbId: 1745960, tmdbId: 361743, popularity: 92, description: 'Aviation action drama in which Pete Mitchell trains a new generation of pilots.' },
  { slug: 'barbie-2023', title: 'Barbie', year: 2023, type: 'movie', imdbId: 1517268, tmdbId: 346698, popularity: 94, description: 'Greta Gerwig fantasy comedy starring Margot Robbie and Ryan Gosling.' },
  { slug: '3-idiots-2009', title: '3 Idiots', year: 2009, type: 'movie', imdbId: 1187043, tmdbId: 20453, popularity: 94, description: 'Indian comedy-drama about friendship, education, and personal ambition.' },
  { slug: 'rrr-2022', title: 'RRR', year: 2022, type: 'movie', imdbId: 8178634, tmdbId: 579974, popularity: 92, description: 'S. S. Rajamouli’s Telugu-language historical action epic.' },
  { slug: 'avatar-the-way-of-water-2022', title: 'Avatar: The Way of Water', year: 2022, type: 'movie', imdbId: 1630029, tmdbId: 76600, popularity: 95, description: 'James Cameron’s science-fiction sequel returning to the world of Pandora.' },
  { slug: 'everything-everywhere-all-at-once-2022', title: 'Everything Everywhere All at Once', year: 2022, type: 'movie', imdbId: 6710474, tmdbId: 545611, popularity: 91, description: 'Multiverse action comedy-drama starring Michelle Yeoh.' },
  { slug: 'deadpool-and-wolverine-2024', title: 'Deadpool & Wolverine', year: 2024, type: 'movie', imdbId: 6263850, tmdbId: 533535, popularity: 94, description: 'Marvel action comedy bringing Deadpool and Wolverine together.' },
  { slug: 'inside-out-2-2024', title: 'Inside Out 2', year: 2024, type: 'movie', imdbId: 22022452, tmdbId: 1022789, popularity: 92, description: 'Pixar sequel exploring new emotions during Riley’s teenage years.' },
  { slug: 'breaking-bad', title: 'Breaking Bad', year: 2008, type: 'tv', imdbId: 903747, tmdbId: 1396, popularity: 100, description: 'Crime drama series created by Vince Gilligan.' },
  { slug: 'game-of-thrones', title: 'Game of Thrones', year: 2011, type: 'tv', imdbId: 944947, tmdbId: 1399, popularity: 98, description: 'Fantasy drama series based on the novels by George R. R. Martin.' },
  { slug: 'stranger-things', title: 'Stranger Things', year: 2016, type: 'tv', imdbId: 4574334, tmdbId: 66732, popularity: 97, description: 'Science-fiction horror series created by the Duffer Brothers.' },
  { slug: 'the-last-of-us', title: 'The Last of Us', year: 2023, type: 'tv', imdbId: 3581920, tmdbId: 100088, popularity: 96, description: 'Post-apocalyptic drama series adapted from the video game.' },
  { slug: 'wednesday', title: 'Wednesday', year: 2022, type: 'tv', imdbId: 13443470, tmdbId: 119051, popularity: 94, description: 'Mystery comedy series centered on Wednesday Addams.' },
  { slug: 'south-park', title: 'South Park', year: 1997, type: 'tv', imdbId: 121955, tmdbId: 2190, popularity: 93, description: 'Animated satirical comedy series created by Trey Parker and Matt Stone.' },
  { slug: 'the-office-us', title: 'The Office', year: 2005, type: 'tv', imdbId: 386676, tmdbId: 2316, popularity: 92, description: 'American workplace mockumentary comedy series.' },
  { slug: 'friends', title: 'Friends', year: 1994, type: 'tv', imdbId: 108778, tmdbId: 1668, popularity: 91, description: 'American sitcom following six friends in New York City.' },
  { slug: 'chernobyl', title: 'Chernobyl', year: 2019, type: 'tv', imdbId: 7366338, tmdbId: 87108, popularity: 89, description: 'Historical drama miniseries about the 1986 nuclear disaster.' },
  { slug: 'the-boys', title: 'The Boys', year: 2019, type: 'tv', imdbId: 1190634, tmdbId: 76479, popularity: 90, description: 'Superhero satire series developed by Eric Kripke.' },
  { slug: 'house-of-the-dragon', title: 'House of the Dragon', year: 2022, type: 'tv', imdbId: 11198330, tmdbId: 94997, popularity: 90, description: 'Fantasy drama and prequel to Game of Thrones.' },
  // Catalog additions verified against OpenSubtitles on 2026-12-14.
  { slug: "dune-1984", title: "Dune", year: 1984, type: 'movie', imdbId: 87182, tmdbId: 841, popularity: 84, description: "David Lynch’s 1984 adaptation of the story of Paul Atreides." },
  { slug: "blade-runner-1982", title: "Blade Runner", year: 1982, type: 'movie', imdbId: 83658, tmdbId: 78, popularity: 84, description: "Rick Deckard tracks replicants in Los Angeles. Check which cut you have." },
  { slug: "blade-runner-2049-2017", title: "Blade Runner 2049", year: 2017, type: 'movie', imdbId: 1856101, tmdbId: 335984, popularity: 84, description: "Officer K uncovers a secret that leads him to Rick Deckard." },
  { slug: "the-hobbit-an-unexpected-journey-2012", title: "The Hobbit: An Unexpected Journey", year: 2012, type: 'movie', imdbId: 903624, tmdbId: 49051, popularity: 84, description: "Bilbo leaves the Shire with Gandalf and a company of dwarves." },
  { slug: "the-hobbit-the-desolation-of-smaug-2013", title: "The Hobbit: The Desolation of Smaug", year: 2013, type: 'movie', imdbId: 1170358, tmdbId: 57158, popularity: 84, description: "Bilbo and the dwarves approach the Lonely Mountain and its dragon." },
  { slug: "the-hobbit-the-battle-of-the-five-armies-2014", title: "The Hobbit: The Battle of the Five Armies", year: 2014, type: 'movie', imdbId: 2310332, tmdbId: 122917, popularity: 84, description: "The final film in the Hobbit trilogy follows the struggle for Erebor." },
  { slug: "the-avengers-2012", title: "The Avengers", year: 2012, type: 'movie', imdbId: 848228, tmdbId: 24428, popularity: 83, description: "The Avengers assemble to defend New York from Loki." },
  { slug: "avengers-infinity-war-2018", title: "Avengers: Infinity War", year: 2018, type: 'movie', imdbId: 4154756, tmdbId: 299536, popularity: 83, description: "Thanos searches for the Infinity Stones in the film preceding Endgame." },
  { slug: "the-godfather-part-iii-1990", title: "The Godfather: Part III", year: 1990, type: 'movie', imdbId: 99674, tmdbId: 242, popularity: 83, description: "Michael Corleone faces his past in the third film of the trilogy." },
  { slug: "the-prestige-2006", title: "The Prestige", year: 2006, type: 'movie', imdbId: 482571, tmdbId: 1124, popularity: 83, description: "Two London magicians compete to perform the perfect illusion." },
  { slug: "memento-2000", title: "Memento", year: 2000, type: 'movie', imdbId: 209144, tmdbId: 77, popularity: 83, description: "Leonard uses notes and photographs to piece together his past." },
  { slug: "dunkirk-2017", title: "Dunkirk", year: 2017, type: 'movie', imdbId: 5013056, tmdbId: 374720, popularity: 83, description: "The evacuation of Dunkirk unfolds on land, at sea and in the air." },
  { slug: "tenet-2020", title: "Tenet", year: 2020, type: 'movie', imdbId: 6723592, tmdbId: 577922, popularity: 82, description: "A spy enters a world where time can run backwards." },
  { slug: "memories-of-murder-2003", title: "Memories of Murder", year: 2003, type: 'movie', imdbId: 353969, tmdbId: 11423, popularity: 82, description: "Detectives investigate a series of murders in rural South Korea." },
  { slug: "the-handmaiden-2016", title: "The Handmaiden", year: 2016, type: 'movie', imdbId: 4016934, tmdbId: 290098, popularity: 82, description: "A maid enters the home of an heiress. The dialogue mixes Korean and Japanese." },
  { slug: "train-to-busan-2016", title: "Train to Busan", year: 2016, type: 'movie', imdbId: 5700672, tmdbId: 396535, popularity: 82, description: "Passengers face a zombie outbreak aboard a train to Busan." },
  { slug: "oldboy-2003", title: "Oldboy", year: 2003, type: 'movie', imdbId: 364569, tmdbId: 670, popularity: 82, description: "The Korean original about a man released after fifteen years in captivity." },
  { slug: "spirited-away-2001", title: "Spirited Away", year: 2001, type: 'movie', imdbId: 245429, tmdbId: 129, popularity: 82, description: "Chihiro takes a job in a bathhouse for spirits." },
  { slug: "your-name-2016", title: "Your Name.", year: 2016, type: 'movie', imdbId: 5311514, tmdbId: 372058, popularity: 81, description: "Two teenagers in different parts of Japan begin switching bodies." },
  { slug: "the-wild-robot-2024", title: "The Wild Robot", year: 2024, type: 'movie', imdbId: 29623480, tmdbId: 1184918, popularity: 81, description: "A robot stranded on an island learns to care for a gosling." },
  { slug: "coco-2017", title: "Coco", year: 2017, type: 'movie', imdbId: 2380307, tmdbId: 354912, popularity: 81, description: "Miguel follows a family mystery into the Land of the Dead." },
  { slug: "avatar-2009", title: "Avatar", year: 2009, type: 'movie', imdbId: 499549, tmdbId: 19995, popularity: 81, description: "Jake Sully travels to Pandora in the first Avatar film." },
  { slug: "batman-begins-2005", title: "Batman Begins", year: 2005, type: 'movie', imdbId: 372784, tmdbId: 272, popularity: 81, description: "Bruce Wayne returns to Gotham at the start of the Dark Knight trilogy." },
  { slug: "the-dark-knight-rises-2012", title: "The Dark Knight Rises", year: 2012, type: 'movie', imdbId: 1345836, tmdbId: 49026, popularity: 81, description: "Batman confronts Bane in the final chapter of the Dark Knight trilogy." },
  { slug: "el-camino-a-breaking-bad-movie-2019", title: "El Camino: A Breaking Bad Movie", year: 2019, type: 'movie', imdbId: 9243946, tmdbId: 559969, popularity: 80, description: "Jesse Pinkman’s story continues after Breaking Bad." },
  { slug: "dangal-2016", title: "Dangal", year: 2016, type: 'movie', imdbId: 5074352, tmdbId: 360814, popularity: 80, description: "A former wrestler trains his daughters for competition." },
  { slug: "pk-2014", title: "PK", year: 2014, type: 'movie', imdbId: 2338151, tmdbId: 297222, popularity: 80, description: "A visitor from another planet asks questions about human beliefs." },
  { slug: "12th-fail-2023", title: "12th Fail", year: 2023, type: 'movie', imdbId: 23849204, tmdbId: 1163258, popularity: 80, description: "A student prepares for India’s civil service exams." },
  { slug: "baahubali-the-beginning-2015", title: "Bāhubali: The Beginning", year: 2015, type: 'movie', imdbId: 2631186, tmdbId: 256040, popularity: 80, description: "The first Baahubali film follows a young man discovering his royal origins." },
  { slug: "the-raid-2011", title: "The Raid", year: 2011, type: 'movie', imdbId: 1899353, tmdbId: 94329, popularity: 80, description: "An Indonesian action thriller set in a Jakarta apartment block." },
  { slug: "the-raid-2-2014", title: "The Raid 2", year: 2014, type: 'movie', imdbId: 2265171, tmdbId: 180299, popularity: 79, description: "Rama goes undercover in the sequel to The Raid." },
  { slug: "city-of-god-2002", title: "City of God", year: 2002, type: 'movie', imdbId: 317248, tmdbId: 598, popularity: 79, description: "A young photographer documents life in Rio de Janeiro." },
  { slug: "amelie-2001", title: "Amélie", year: 2001, type: 'movie', imdbId: 211915, tmdbId: 194, popularity: 79, description: "A Parisian waitress quietly changes the lives of those around her." },
  { slug: "the-intouchables-2011", title: "The Intouchables", year: 2011, type: 'movie', imdbId: 1675434, tmdbId: 77338, popularity: 79, description: "An unlikely friendship develops between Philippe and his caregiver Driss." },
  { slug: "better-call-saul", title: "Better Call Saul", year: 2015, type: 'tv', imdbId: 3032476, tmdbId: 60059, popularity: 79, description: "Jimmy McGill becomes the lawyer known as Saul Goodman." },
  { slug: "dune-prophecy", title: "Dune: Prophecy", year: 2024, type: 'tv', imdbId: 10466872, tmdbId: 90228, popularity: 79, description: "A series set long before the events of the Dune films." },
  { slug: "dark", title: "Dark", year: 2017, type: 'tv', imdbId: 5753856, tmdbId: 70523, popularity: 78, description: "A disappearance connects several generations in the German town of Winden." },
  { slug: "squid-game", title: "Squid Game", year: 2021, type: 'tv', imdbId: 10919420, tmdbId: 93405, popularity: 78, description: "Contestants in debt compete in a series of dangerous childhood games." },
  { slug: "sherlock", title: "Sherlock", year: 2010, type: 'tv', imdbId: 1475582, tmdbId: 19885, popularity: 78, description: "Holmes and Watson investigate cases in modern London." },
  { slug: "peaky-blinders", title: "Peaky Blinders", year: 2013, type: 'tv', imdbId: 2442560, tmdbId: 60574, popularity: 78, description: "The Shelby family builds its influence in Birmingham after World War I." },
  { slug: "the-mandalorian", title: "The Mandalorian", year: 2019, type: 'tv', imdbId: 8111088, tmdbId: 82856, popularity: 78, description: "A lone bounty hunter travels the galaxy with Grogu." },
  { slug: "severance", title: "Severance", year: 2022, type: 'tv', imdbId: 11280740, tmdbId: 95396, popularity: 78, description: "Lumon employees have separate memories at work and at home." },
  { slug: "the-bear", title: "The Bear", year: 2022, type: 'tv', imdbId: 14452776, tmdbId: 136315, popularity: 77, description: "A chef returns to Chicago to run his family’s sandwich shop." },
  { slug: "attack-on-titan", title: "Attack on Titan", year: 2013, type: 'tv', imdbId: 2560140, tmdbId: 1429, popularity: 77, description: "An anime series about humanity living behind walls to escape the Titans." },
  { slug: "death-note", title: "Death Note", year: 2006, type: 'tv', imdbId: 877057, tmdbId: 13916, popularity: 77, description: "Light Yagami discovers a notebook with supernatural powers." },
  { slug: "shogun", title: "Shōgun", year: 2024, type: 'tv', imdbId: 2788316, tmdbId: 126308, popularity: 77, description: "A political drama set in Japan with Japanese and English dialogue." },
  { slug: "the-queens-gambit", title: "The Queen's Gambit", year: 2020, type: 'tv', imdbId: 10048342, tmdbId: 87739, popularity: 77, description: "Beth Harmon rises through the ranks of competitive chess." },
  { slug: "money-heist", title: "Money Heist", year: 2017, type: 'tv', imdbId: 6468322, tmdbId: 71446, popularity: 77, description: "The Professor recruits a team for a heist in Madrid." },
]

// Only explicitly verified seasons and episodes get canonical URLs.
// Keep the provider's parent IMDb ID distinct from each episode's own ID.
const seasons: Array<{ series: string; season: number; episodes: [number, number, string][] }> = [
  { series: 'breaking-bad', season: 1, episodes: [
    [1, 959621, 'Pilot'],
    [2, 1054724, "Cat's in the Bag..."],
    [3, 1054725, '...And the Bag’s in the River'],
    [4, 1054726, 'Cancer Man'],
    [5, 1054727, 'Gray Matter'],
    [6, 1054728, "Crazy Handful of Nothin'"],
    [7, 1054729, 'A No Rough Stuff Type Deal'],
  ] },
  { series: 'chernobyl', season: 1, episodes: [
    [1, 8162428, '1:23:45'],
    [2, 8482972, 'Please Remain Calm'],
    [3, 9166672, 'Open Wide, O Earth'],
    [4, 9166678, 'The Happiness of All Mankind'],
    [5, 9166696, 'Vichnaya Pamyat'],
  ] },
]

export const catalogParts: CatalogSeed[] = seasons.flatMap(({ series, season, episodes }) => {
  const parent = catalogSeeds.find(media => media.type === 'tv' && media.slug === series)
  if (!parent) throw new Error('Missing series: ' + series)
  const entry = { ...parent, slug: series + '/season-' + season, seriesSlug: series, season }
  return [entry, ...episodes.map(([episode, episodeImdbId, episodeTitle]) => ({
    ...entry, slug: entry.slug + '/episode-' + episode, episode, episodeImdbId, episodeTitle,
  }))]
})

export function catalogPath(media: CatalogSeed) {
  return '/subtitles/' + media.type + '/' + media.slug
}

export function catalogTitle(media: CatalogSeed) {
  if (!media.season) return media.title + ' (' + media.year + ')'
  const season = 'S' + String(media.season).padStart(2, '0')
  const episode = media.episode ? 'E' + String(media.episode).padStart(2, '0') + ' · ' + media.episodeTitle : ''
  return media.title + ' ' + season + episode
}

export function catalogSearchTitle(media: { title: string; season?: number; episode?: number }) {
  if (!media.season) return media.title
  const season = ' S' + String(media.season).padStart(2, '0')
  return media.title + season + (media.episode ? 'E' + String(media.episode).padStart(2, '0') : '')
}

// The twelve most viewed titles from 4–13 December 2026. A stable sample keeps
// language checks bounded and shareable across interface locales.
const featuredSlugs = [
  'dune-2021', 'the-lord-of-the-rings-the-fellowship-of-the-ring-2001', 'avengers-endgame-2019',
  'the-godfather-1972', 'parasite-2019', 'interstellar-2014', 'the-shawshank-redemption-1994',
  'the-godfather-part-ii-1974', 'breaking-bad', 'chernobyl', 'the-dark-knight-2008', 'pulp-fiction-1994',
]
export const featuredTitles = featuredSlugs.flatMap(slug => catalogSeeds.filter(media => media.slug === slug))

export function popularCatalogTitles(days: Record<string, number>[], limit = 12) {
  const counts = new Map<string, number>()
  for (const day of days) {
    for (const [path, views] of Object.entries(day)) {
      const key = path.split('/').slice(0, 2).join('/')
      if (Number.isFinite(views) && views > 0) counts.set(key, (counts.get(key) || 0) + views)
    }
  }
  const score = (item: CatalogSeed) => counts.get(item.type + '/' + item.slug) || 0
  const ranked = catalogSeeds.filter(item => score(item)).sort((a, b) => score(b) - score(a))
  return [...new Set([...ranked, ...featuredTitles])].slice(0, limit)
}

export interface CatalogLanguageAvailability {
  total: number
  humanCount: number
  machineOnly: boolean
  best: CatalogSubtitle | null
  fetched: boolean
  importOnly?: boolean
}

const API_URL = 'https://api.opensubtitles.com/api/v1/subtitles'
const OPENSUBTITLES_URL = 'https://www.opensubtitles.com'
const CACHE_SECONDS = 21_600
const languageQuery = catalogLanguages.flatMap(({ code }) =>
  code === 'pt' ? ['pt-br', 'pt-pt'] : code === 'es' ? ['es', 'sp', 'ea'] : [code]).join(',')

interface OpenSubtitlesSourceAttributes {
  url?: unknown
  slug?: unknown
}

export function getOpenSubtitlesSourceUrl(attributes?: OpenSubtitlesSourceAttributes): string {
  if(removedRelease(attributes))return OPENSUBTITLES_URL + '/'
  if (unavailableSourcePage(attributes)) return ''
  if (typeof attributes?.url === 'string' && /^https:\/\/(?:www\.)?opensubtitles\.com\/[a-z-]+\/subtitles\/(?!null(?:\/|$)|undefined(?:\/|$))[^/?#]+/i.test(attributes.url)) {
    return attributes.url
  }

  const slug = typeof attributes?.slug === 'string' ? attributes.slug.trim() : ''
  if (/^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u.test(slug) && !/^(?:null|undefined)$/i.test(slug)) {
    return `${OPENSUBTITLES_URL}/en/subtitles/${encodeURIComponent(slug)}`
  }

  return `${OPENSUBTITLES_URL}/`
}

export function getCatalogSeed(type: CatalogMediaType, slug: string) {
  return catalogSeeds.find(seed => seed.type === type && seed.slug === slug)
    ?? catalogParts.find(seed => seed.type === type && seed.slug === slug)
}

function emptyResult(media: CatalogSeed): CatalogResult {
  return { media, subtitles: [], total: 0, languageCounts: {}, sampledLanguages: [], fetched: false }
}

export function buildSearchUrl(media: CatalogSeed, languages?: string) {
  const url = new URL(API_URL)
  url.searchParams.set(media.type === 'movie' ? 'imdb_id' : 'parent_imdb_id', String(media.imdbId))
  if (languages) url.searchParams.set('languages', languages)
  url.searchParams.set('per_page', '50')
  url.searchParams.set('page', '1')
  url.searchParams.set('type', media.type === 'movie' ? 'movie' : 'episode')
  if (media.season) url.searchParams.set('season_number', String(media.season))
  if (media.episode) url.searchParams.set('episode_number', String(media.episode))
  return url
}

export function parseSubtitles(data: any, media: CatalogSeed, languages?: string): CatalogSubtitle[] {
  const codes = languages?.split(',')
  const seen = new Set<string>()
  return (Array.isArray(data?.data) ? data.data : []).filter((item: any) => {
    const a = item?.attributes
    const d = a?.feature_details
    if (!d || !item.id || seen.has(String(item.id)) || !a.language) return false
    if (codes && !codes.includes(String(a.language).toLowerCase())) return false
    if (media.type === 'movie' && (d.feature_type !== 'Movie' || Number(d.imdb_id) !== media.imdbId)) return false
    if (media.type === 'tv' && (d.feature_type !== 'Episode' || Number(d.parent_imdb_id) !== media.imdbId)) return false
    if (media.season && Number(d.season_number) !== media.season) return false
    if (media.episode && (Number(d.episode_number) !== media.episode || Number(d.imdb_id) !== media.episodeImdbId)) return false
    const page = getOpenSubtitlesSourceUrl(a)
    if (page === OPENSUBTITLES_URL + '/') return false
    if (!page && !a.files?.some((file: {file_id: number}) =>
      Number.isSafeInteger(file.file_id) && file.file_id > 0 && !obsoleteImport(file.file_id))) return false
    seen.add(String(item.id))
    return true
  }).map((item: any) => ({
    id: String(item.id),
    fileIds: (Array.isArray(item.attributes?.files) ? item.attributes.files : [])
      .map((file: { file_id: number }) => file.file_id).filter((id: number) => Number.isSafeInteger(id) && id > 0 && !obsoleteImport(id)),
    season: item.attributes?.feature_details?.season_number,
    episode: item.attributes?.feature_details?.episode_number,
    language: String(item.attributes?.language || 'unknown').toLowerCase(),
    release: String(item.attributes?.release || item.attributes?.feature_details?.movie_name || media.title),
    fps: Number.isFinite(Number(item.attributes?.fps)) && Number(item.attributes?.fps) > 0 ? Number(item.attributes.fps) : null,
    trusted: Boolean(item.attributes?.from_trusted),
    hearingImpaired: Boolean(item.attributes?.hearing_impaired),
    aiTranslated: Boolean(item.attributes?.ai_translated),
    machineTranslated: Boolean(item.attributes?.machine_translated),
    downloadCount: Number(item.attributes?.download_count || 0),
    sourceUrl: getOpenSubtitlesSourceUrl(item.attributes),
    publicId: publicRelease(getOpenSubtitlesSourceUrl(item.attributes),item.attributes.legacy_subtitle_id),
    uploadDate: item.attributes?.upload_date ? String(item.attributes.upload_date) : null,
  }))
}

export function catalogFileAllowed(result: CatalogResult, fileId: unknown): fileId is number {
  return typeof fileId === 'number' && fileId > 0 && Number.isSafeInteger(fileId) &&
    result.fetched && result.subtitles.some(item => item.fileIds.includes(fileId))
}

function countLanguages(subtitles: CatalogSubtitle[]) {
  return subtitles.reduce<Record<string, number>>((counts, subtitle) => {
    counts[subtitle.language] = (counts[subtitle.language] || 0) + 1
    return counts
  }, {})
}

// The API allows ~5 requests/second per client and answers bursts with 429 +
// Retry-After: 1. Searches that miss the CDN count against that limit, so after a
// 429 every search in this server instance is paced through shared slots instead
// of retrying in parallel and colliding again. Pacing switches off again once no
// 429 has been seen for a while, so cached (warm) renders stay fast.
const PACE_MS = 350
const THROTTLE_WINDOW_MS = 10_000
let throttledUntil = 0
let nextSlot = 0

async function takeRequestSlot() {
  const now = Date.now()
  if (now >= throttledUntil) return
  const slot = Math.max(now, nextSlot)
  nextSlot = slot + PACE_MS
  if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now))
}

function noteRateLimited(retryAfterMs: number) {
  const now = Date.now()
  throttledUntil = now + THROTTLE_WINDOW_MS
  nextSlot = Math.max(nextSlot, now + retryAfterMs)
}

/** One cached OpenSubtitles search. Returns null on any non-OK response after retries. */
async function fetchOpenSubtitles(url: URL, key: string, tag: string, media: CatalogSeed): Promise<{ total: number; subtitles: CatalogSubtitle[] } | null> {
  const attempts = 5
  let response: Response | null = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await takeRequestSlot()
    response = await fetch(url, {
      // A server render can otherwise memoize the first failed GET, including
      // its 429. Keep the shared cache for successful responses.
      signal: AbortSignal.timeout(10000),
      headers: {
        'Api-Key': key,
        Accept: 'application/json',
        'User-Agent': 'SubtitleBot v1.0 (https://www.subtitlebot.com)',
      },
      next: { revalidate: CACHE_SECONDS, tags: [tag] },
    })
    if (response.ok || (response.status !== 429 && response.status < 500) || attempt === attempts - 1) break
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after'))
      // Leave long limits to the next visit. Spread retries across instances.
      if (retryAfter > 5) break
      noteRateLimited((retryAfter > 0 ? retryAfter * 1000 : 1000) + Math.random() * 350)
    } else {
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1) + Math.random() * 400))
    }
  }
  if (!response?.ok) {
    console.warn(`[subtitle-catalog] OpenSubtitles search failed (${response?.status ?? 'no response'}): ${url.search}`)
    return null
  }
  const data = await response.json()
  const subtitles = parseSubtitles(data, media, url.searchParams.get('languages') || undefined)
  const completeSample = subtitles.length > 0 && data.data.length === subtitles.length
  return { total: completeSample ? Number(data.total_count || subtitles.length) : subtitles.length, subtitles }
}

/** Trusted first, then human-made, then most downloaded. */
export function pickBestSubtitle(subtitles: CatalogSubtitle[]): CatalogSubtitle | null {
  const human = (subtitle: CatalogSubtitle) => Number(!(subtitle.aiTranslated || subtitle.machineTranslated))
  return [...subtitles].sort((a, b) => Number(b.trusted) - Number(a.trusted) || human(b) - human(a) || b.downloadCount - a.downloadCount)[0] || null
}

export async function fetchCatalogResult(media: CatalogSeed): Promise<CatalogResult> {
  const key = process.env.OPENSUBTITLES_API_KEY
  if (!key) return emptyResult(media)

  try {
    const tag = `subtitle-catalog-${media.type}-${media.slug}`
    const primary = await fetchOpenSubtitles(buildSearchUrl(media, languageQuery), key, tag, media)
    if (!primary) return emptyResult(media)
    // Only fetch the wider sample when the first response cannot support
    // an indexed detail page or a direct English import.
    const broad = primary.subtitles.length >= 2 && primary.subtitles.some(s => s.language === 'en' && s.fileIds.length)
      ? null : await fetchOpenSubtitles(buildSearchUrl(media), key, tag + '-all', media).catch(() => null)
    const merged = new Map<string, CatalogSubtitle>()
    for (const subtitle of [...primary.subtitles, ...(broad?.subtitles || [])]) merged.set(subtitle.id, subtitle)
    const sampledLanguages = Object.entries(countLanguages([...merged.values()]))
      .sort((a, b) => b[1] - a[1])
      .map(([code]) => code)

    return {
      media,
      subtitles: [...merged.values()],
      total: Math.max(primary.total, broad?.total || 0, merged.size),
      languageCounts: countLanguages([...merged.values()]),
      sampledLanguages,
      fetched: true,
    }
  } catch {
    return emptyResult(media)
  }
}

/** Live availability of one language for a title. `osCodes` are OpenSubtitles language codes (see subtitle-catalog-languages). */
export async function fetchCatalogLanguageAvailability(media: CatalogSeed, osCodes: string[]): Promise<CatalogLanguageAvailability> {
  const none: CatalogLanguageAvailability = { total: 0, humanCount: 0, machineOnly: false, best: null, fetched: false }
  const key = process.env.OPENSUBTITLES_API_KEY
  if (!key || !osCodes.length) return none

  try {
    const codes = osCodes.join(',')
    const result = await fetchOpenSubtitles(buildSearchUrl(media, codes), key, `subtitle-catalog-${media.type}-${media.slug}-${codes.replace(/,/g, '-')}`, media)
    if (!result) return none
    // The language finder promises a working public link. Import-only files
    // remain in the translation selector and the catalog's file list.
    const linked = result.subtitles.filter(subtitle => subtitle.sourceUrl)
    const total = linked.length === result.subtitles.length ? result.total : linked.length
    const human = linked.filter((subtitle) => !subtitle.aiTranslated && !subtitle.machineTranslated)
    return {
      total,
      humanCount: human.length,
      importOnly: !linked.length && result.subtitles.length > 0,
      machineOnly: total > 0 && human.length === 0,
      best: pickBestSubtitle(human.length ? human : linked),
      fetched: true,
    }
  } catch {
    return none
  }
}

export interface CatalogLanguageTitle {
  media: CatalogSeed
  total: number
}

/**
 * Featured titles that currently have subtitles in one catalog language
 * (`osCodes` from toOpenSubtitlesLanguageCodes). Each title gets its own
 * per-language search (shared with the finder's cache), so catalog languages
 * never compete for slots in one mixed 50-item sample.
 */
export async function fetchLanguageCatalogTitles(osCodes: string[], limit = 12): Promise<CatalogLanguageTitle[]> {
  const featured = featuredTitles.slice(0, limit)
  const titles: CatalogLanguageTitle[] = []
  // Limit concurrent uncached lookups when several language pages regenerate.
  let next = 0
  await Promise.all(Array.from({ length: 2 }, async () => {
    while (next < featured.length) {
      const index = next++
      titles[index] = { media: featured[index], total: (await fetchCatalogLanguageAvailability(featured[index], osCodes)).total }
    }
  }))
  return titles.filter((title) => title.total > 0)
}

const collections = [
  ['dune-1984', 'dune-2021', 'dune-part-two-2024', 'dune-prophecy', 'blade-runner-2049-2017'],
  ['blade-runner-1982', 'blade-runner-2049-2017', 'the-matrix-1999', 'interstellar-2014'],
  ['breaking-bad', 'better-call-saul', 'el-camino-a-breaking-bad-movie-2019'],
  ['the-godfather-1972', 'the-godfather-part-ii-1974', 'the-godfather-part-iii-1990', 'goodfellas-1990'],
  ['batman-begins-2005', 'the-dark-knight-2008', 'the-dark-knight-rises-2012', 'the-batman-2022', 'joker-2019'],
  ['inception-2010', 'interstellar-2014', 'tenet-2020', 'memento-2000', 'the-prestige-2006', 'dunkirk-2017', 'oppenheimer-2023'],
  ['the-avengers-2012', 'avengers-infinity-war-2018', 'avengers-endgame-2019', 'spider-man-no-way-home-2021'],
  ['the-hobbit-an-unexpected-journey-2012', 'the-hobbit-the-desolation-of-smaug-2013', 'the-hobbit-the-battle-of-the-five-armies-2014',
    'the-lord-of-the-rings-the-fellowship-of-the-ring-2001', 'the-lord-of-the-rings-the-two-towers-2002', 'the-lord-of-the-rings-the-return-of-the-king-2003'],
  ['parasite-2019', 'oldboy-2003', 'memories-of-murder-2003', 'the-handmaiden-2016', 'train-to-busan-2016', 'squid-game'],
  ['the-raid-2011', 'the-raid-2-2014'],
  ['avatar-2009', 'avatar-the-way-of-water-2022'],
  ['south-park', 'south-park-bigger-longer-uncut-1999'],
  ['game-of-thrones', 'house-of-the-dragon'],
  ['attack-on-titan', 'death-note', 'your-name-2016', 'spirited-away-2001'],
  ['3-idiots-2009', 'pk-2014', 'dangal-2016', '12th-fail-2023', 'baahubali-the-beginning-2015', 'rrr-2022'],
]

export function relatedCatalogSeeds(media: CatalogSeed, limit = 6) {
  const slug = media.seriesSlug || media.slug
  const nearby = new Set(collections.filter(group => group.includes(slug)).flat())
  return catalogSeeds.filter(seed => seed.slug !== slug && (seed.type === media.type || nearby.has(seed.slug)))
    .sort((a, b) => Number(nearby.has(b.slug)) - Number(nearby.has(a.slug)) || b.popularity - a.popularity)
    .slice(0, limit)
}

export function getCatalogByType(type: CatalogMediaType) {
  return catalogSeeds.filter((seed) => seed.type === type).sort((a, b) => b.popularity - a.popularity)
}
