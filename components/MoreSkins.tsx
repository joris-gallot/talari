// More Skins (Settings, Appearance): the skins people share on talari.dev, each with the window under it, added and
// picked in one press.
import { colorScheme, effect, Image, openUrl, Scroll, Text, untracked, View } from "nsh";
import { type GallerySkin, weight } from "../gateway/gallery";
import { addGallerySkin, galleryAction, galleryPage, galleryRefusal, gallerySkins, galleryState, loadGallery, pickGallerySkin } from "../store/gallery";
import { Button, Dialog, LoadState } from "../ui";

/** The gallery in a dialog, read again each time it opens. */
export function MoreSkinsDialog(props: { open: boolean; onClose: () => void }) {
  effect(() => {
    if (props.open) untracked(() => void loadGallery());
  });
  return (
    <Dialog
      open={props.open}
      wide
      title="More Skins"
      description="Skins people share on talari.dev. Adding one picks it."
      onClose={props.onClose}
      testID="more-skins"
      actions={
        <>
          <Button label="Share Yours…" variant="ghost" icon="arrow-up-right" onPress={() => void openUrl(`${galleryPage()}#share`)} />
          <Button label="Done" onPress={props.onClose} />
        </>
      }
    >
      <Gallery />
    </Dialog>
  );
}

function Gallery() {
  return (
    <Scroll class="-mx-5 h-80 border-y border-border" contentClass="gap-1 px-3 py-2">
      <LoadState state={galleryState()} loading="Loading the skins people share" failed="Talari could not reach talari.dev." onRetry={() => void loadGallery()} placeholder="spinner">
        <If when={gallerySkins().length} else={<Text class="py-16 text-center text-sm text-muted-foreground">No skins are shared yet.</Text>}>
          <Each of={gallerySkins()} key={(skin) => skin.id}>
            {(skin) => <GalleryRow skin={skin()} />}
          </Each>
        </If>
      </LoadState>
    </Scroll>
  );
}

const labels = { add: "Add", adding: "Add", pick: "Use", picked: "In Use" } as const;

function GalleryRow(props: { skin: GallerySkin }) {
  const action = () => galleryAction(props.skin.id);
  const byline = () => [props.skin.author && `By ${props.skin.author}`, props.skin.size !== null && weight(props.skin.size)].filter(Boolean).join(" · ");
  return (
    <View class="flex-row items-center gap-4 rounded-lg p-2" testID={`gallery-${props.skin.id}`}>
      <View style={{ aspectRatio: 1920 / 1360 }} class="w-40 overflow-hidden rounded-md border border-border bg-muted">
        <If when={props.skin.preview}>
          {(preview) => <Image src={colorScheme() === "dark" ? preview().dark : preview().light} class="absolute inset-0" style={{ objectFit: "cover" }} accessibilityLabel={`Talari under ${props.skin.name}`} />}
        </If>
      </View>
      <View class="min-w-0 flex-1 gap-0.5">
        <Text class="text-sm font-medium text-foreground">{props.skin.name}</Text>
        <If when={byline()}>
          <Text class="text-xs text-muted-foreground">{byline()}</Text>
        </If>
        <If when={props.skin.description}>
          <Text class="mt-1 text-sm text-muted-foreground">{props.skin.description}</Text>
        </If>
        <If when={galleryRefusal(props.skin.id)}>
          <Text class="mt-1 text-xs text-destructive">{galleryRefusal(props.skin.id)}</Text>
        </If>
      </View>
      <Button
        label={labels[action()]}
        name={`${labels[action()]} ${props.skin.name}`}
        size="sm"
        variant={action() === "add" || action() === "adding" ? "primary" : "ghost"}
        loading={action() === "adding"}
        disabled={action() === "picked"}
        onPress={() => (action() === "pick" ? pickGallerySkin(props.skin.id) : void addGallerySkin(props.skin))}
      />
    </View>
  );
}
