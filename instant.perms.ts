import type { InstantRules } from "@instantdb/react";

const rules = {
  profiles: {
    allow: {
      view: "true",
      create: "isOwner",
      update: "isOwner",
      delete: "false",
    },
    bind: ["isOwner", "auth.id != null && auth.id == data.id"],
  },
  songs: {
    allow: {
      view: "data.isPublic == true || isAuthor",
      create: "auth.id != null",
      update: "isAuthor",
      delete: "isAuthor",
    },
    bind: ["isAuthor", "auth.id in data.ref('author.user.id')"],
  },
} satisfies InstantRules;

export default rules;