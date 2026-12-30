# ArkType AOT

- Import `shared/src/arktype.config` first in Type definitions. Use `'key?': T`, inline morphs and static Types.
- Pass copies of schema constants to opaque code like Drizzle and `<For>`. Annotate untraceable values before accessing `.label`, `.message`, `.to` or `.select`.
