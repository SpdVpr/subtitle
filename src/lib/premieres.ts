// Public movie records checked against provider metadata, 18 December 2026.
// Only reviewed records can appear on the public shelf, never visitor queries.
// A matching movie ID does not imply that a given language is available.
export const premieres=[
  {imdbId:21357150,title:'Avengers: Doomsday',year:2026},
  {imdbId:31378509,title:'Dune: Part Three',year:2026},
  {imdbId:33764258,title:'The Odyssey',year:2026},
  {imdbId:27988879,title:'Ramayana: Rise of a Legend',year:2026},
  {imdbId:22084616,title:'Spider-Man: Brand New Day',year:2026},
  {imdbId:37287335,title:'Obsession',year:2026},
  {imdbId:11995650,title:'I Play Rocky',year:2026},
  {imdbId:38973703,title:'Proxies',year:2026},
  {imdbId:45368240,title:'You Can See Everything',year:2026},
]
export function premierePath(movie:typeof premieres[number]){
  const p=new URLSearchParams({q:movie.title,type:'movie',year:String(movie.year),premiere:String(movie.imdbId)})
  return '/subtitles-search?'+p
}
export function identifyPremiere(params:URLSearchParams){
  if(params.get('type')!=='movie')return
  const movie=premieres.find(m=>String(m.imdbId)===params.get('premiere') && m.title===params.get('q')&&String(m.year)===params.get('year'))
  if(movie)return {type:'movie' as const,imdbId:String(movie.imdbId),title:movie.title,year:movie.year}
}
export function recentPremieres(counts:Map<number,number>,year:number){
  return premieres.filter(m=>m.year>=year-1&&m.year<=year)
    .sort((a,b)=>(counts.get(b.imdbId)||0)-(counts.get(a.imdbId)||0))
}
