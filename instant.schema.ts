import { i } from "@instantdb/react";

const _schema = i.schema({
  entities: {
    $users: i.entity({
      email: i.string().unique().indexed().optional(),
    }),
    profiles: i.entity({
      username: i.string(),
      createdAt: i.number(),
    }),
    songs: i.entity({
      title: i.string(),
      tempo: i.number(),
      notes: i.json<{
        time: number;
        pitch: number;
        duration: number;
        channel: number;
      }[]>(),
      isPublic: i.boolean(),
      createdAt: i.number().indexed(),
      updatedAt: i.number(),
    }),
  },
  links: {
    userProfiles: {
      forward: { on: "profiles", has: "one", label: "user" },
      reverse: { on: "$users", has: "one", label: "profile" },
    },
    songAuthors: {
      forward: { on: "songs", has: "one", label: "author", required: true },
      reverse: { on: "profiles", has: "many", label: "songs" },
    },
  },
  rooms: {
    playback: {
      presence: i.entity({
        currentSongId: i.string().optional(),
        playbackPosition: i.number().optional(),
      }),
    },
  },
});

type _AppSchema = typeof _schema;
interface AppSchema extends _AppSchema {}
const schema: AppSchema = _schema;

export type { AppSchema };
export default schema;