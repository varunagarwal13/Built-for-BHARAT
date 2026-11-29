import Dexie, { type Table } from "dexie"
import type { AudioBlobRecord, SessionRecord } from "../domain/contracts"

export class TeachBackDB extends Dexie {
  sessions!: Table<SessionRecord, string>
  audioBlobs!: Table<AudioBlobRecord, string>
  constructor(name = "DischargeTeachBack") {
    super(name)
    this.version(1).stores({
      sessions: "&sessionId, createdAt, templateId, kind",
      audioBlobs: "&sessionId, sha256",
    })
  }
}

export const defaultDb = new TeachBackDB()
