import { fixedMetadata } from '@/i18n/international-metadata'
import Page from '@/app/subtitles-search/page'

export const revalidate = 21600
export const generateMetadata = fixedMetadata(["subtitles-search"])

export default Page
