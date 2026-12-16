const driveFile = "https://drive.google.com/file/d/1jCJyWVvp6RqnqZfCZGQo3SsDUVfd5Rnn";

// Release requires owner permission, anonymous playback verification and owner editorial approval.
export const homeClassRecordingReleaseApproved = false;

export const homeClassRecording = {
  title: "Session 8: Wave Equations",
  previewUrl: `${driveFile}/preview`,
  viewUrl: `${driveFile}/view`,
} as const;
