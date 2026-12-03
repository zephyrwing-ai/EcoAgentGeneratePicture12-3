export type OutputSpec = "square_main" | "portrait_main" | "detail_portrait";

export type ImageSize = {
  width: number;
  height: number;
};

export const outputSizes: Readonly<Record<OutputSpec, ImageSize>> = {
  square_main: { width: 1600, height: 1600 },
  portrait_main: { width: 1200, height: 1600 },
  detail_portrait: { width: 1200, height: 1600 }
};

export type LayerReference = {
  bucket: string;
  objectKey: string;
  checksum: string;
};

export type RenderManifest = {
  outputSpec: OutputSpec;
  subject: LayerReference;
  scene: LayerReference;
  textLayerVersion: string;
  policyVersion: string;
  renderedText: readonly string[];
};

export interface Compositor {
  compose(input: {
    outputSpec: OutputSpec;
    subject: LayerReference;
    scene: LayerReference;
    manifest: RenderManifest;
  }): Promise<{
    image: Buffer;
    thumbnail: Buffer;
    manifest: RenderManifest;
  }>;
}

export * from "./image-pipeline.js";
