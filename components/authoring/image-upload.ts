"use client";
import { useState } from "react";
import { useAuthorMediaUpload } from "./media-controls";

/**
 * Uploads one statement image and hands its id on. A question box can also pass a pasted or dropped file to `addFile`.
 * Statement images only: a solution image or a PDF never comes through here, so a picture set with it is always public safe.
 */
export function useImageUpload(provisional: boolean, onAdd: (mediaId: string) => void) {
  const media = useAuthorMediaUpload("statement-image");
  const [note, setNote] = useState("");
  async function addFile(file: File) {
    if (provisional) {
      setNote("Write your question first, then add the image.");
      return;
    }
    setNote("");
    const info = await media.upload(file);
    if (info) onAdd(info.id);
  }
  return { media, note, addFile };
}
export type ImageUpload = ReturnType<typeof useImageUpload>;
