import type { Upload } from "@/shared/campus";
import { requireThat as check } from "../records/register";
import { inspectZip, MAX_FILE } from "../records/files";
export async function attachments(raw: unknown): Promise<Upload[]> {
  if (!raw) return [];
  check(
    Array.isArray(raw) && raw.length <= 3,
    "Use at most three attachments.",
  );
  const files: Upload[] = [];
  for (const item of raw) {
    check(
      item &&
        typeof item.name === "string" &&
        typeof item.bytes === "string" &&
        /^[\w .()-]{1,96}\.(pdf|jpg|jpeg|png|txt|docx|pptx)$/i.test(item.name),
      "Use a plain file name and an allowed format.",
    );
    const b = Buffer.from(item.bytes, "base64");
    check(
      b.length && b.length <= MAX_FILE && b.toString("base64") === item.bytes,
      "Choose a valid file up to 512 KiB.",
    );
    const ext = item.name.split(".").at(-1).toLowerCase();
    const sig = b.subarray(0, 8).toString("hex");
    if (ext === "docx" || ext === "pptx") {
      check(
        sig.startsWith("504b0304") &&
          b.includes(
            Buffer.from(
              ext === "docx" ? "word/document.xml" : "ppt/presentation.xml",
            ),
          ),
        "Invalid Office document.",
      );
      await inspectZip(b);
    } else
      check(
        ext === "pdf"
          ? sig.startsWith("255044462d")
          : ext === "txt"
            ? !b.includes(0) && !b.toString().includes("\uFFFD")
            : ext === "png"
              ? sig === "89504e470d0a1a0a"
              : sig.startsWith("ffd8ff"),
        "File content does not match its type.",
      );
    files.push({ name: item.name, bytes: item.bytes });
  }
  return files;
}
