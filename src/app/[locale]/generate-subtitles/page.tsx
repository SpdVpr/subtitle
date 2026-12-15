import { GenerationPage, generationMetadata } from '@/components/generation/generation-page'

type Props = {params:Promise<{locale:string}>}
export async function generateMetadata({params}:Props) { return generationMetadata((await params).locale) }
export default async function Page({params}:Props) { return <GenerationPage locale={(await params).locale}/> }
