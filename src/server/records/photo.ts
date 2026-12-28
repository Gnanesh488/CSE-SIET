import sharp from "sharp";
import { RecordError } from "./register";
// Decode once and store only an orientation-corrected, metadata-free thumbnail.
export async function thumbnail(bytes: Buffer) {
  try {
    if (
      bytes.length > 512 * 1024 ||
      !(
        bytes.subarray(0, 3).toString("hex") === "ffd8ff" ||
        bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      )
    )
      throw Error();
    const source = sharp(bytes, {
      limitInputPixels: 4096000,
      failOn: "warning",
    });
    const info = await source.metadata();
    if (!["png", "jpeg"].includes(info.format) || (info.pages ?? 1) !== 1)
      throw Error();
    const image = await source
      .rotate()
      .resize(192, 192, { fit: "cover" })
      .flatten({ background: "white" })
      .jpeg({ quality: 84 })
      .toBuffer();
    return "data:image/jpeg;base64," + image.toString("base64");
  } catch {
    throw new RecordError(
      "Use a single JPEG or PNG up to 512 KiB and 4 megapixels.",
    );
  }
}
