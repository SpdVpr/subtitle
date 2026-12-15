import { jimaku } from '@/lib/jimaku-server'
import { jimakuFile, type AnimeFile } from '@/lib/jimaku'

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const id = params.get('id') || ''
  const episode = params.get('episode') || ''
  if (!/^[1-9]\d{0,8}$/.test(id) || (episode && !/^\d{1,5}$/.test(episode))) {
    return Response.json({ error: 'invalid' }, { status: 400 })
  }
  const path = id + '/files' + (episode ? '?episode=' + Number(episode) : '')
  return jimaku(request, path, entries => (entries as AnimeFile[])
    .filter(file => jimakuFile(file, Number(id)))
    .map(({ name, url, size }) => ({ name, url, size })))
}
