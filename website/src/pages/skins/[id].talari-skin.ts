import type { APIRoute, GetStaticPaths } from 'astro'
import { gallerySkins } from '../../lib/gallery'

// Each gallery skin's file as it is in the repository, at a link that lasts: the app's Add from Link takes it.
export const getStaticPaths = (() => gallerySkins.map(skin => ({ params: { id: skin.id }, props: { bytes: skin.bytes } }))) satisfies GetStaticPaths

export const GET: APIRoute<{ bytes: Uint8Array<ArrayBuffer> }> = ({ props }) => new Response(props.bytes, { headers: { 'Content-Type': 'application/octet-stream' } })
