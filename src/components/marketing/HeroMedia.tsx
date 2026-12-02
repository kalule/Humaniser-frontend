import { MEDIA } from '../../content/home/media'
import { MediaClip } from './MediaClip'
import { HeroMediaSlot } from './HeroMediaSlot'

/** The hero's real product clip (poster first, video only once on screen); the code-built panel if it is missing. */
export function HeroMedia() {
  return <MediaClip asset={MEDIA.hero} priority fallback={<HeroMediaSlot />} className="mx-auto w-full max-w-xl lg:max-w-none" />
}
