import { z } from "zod";
import { paginate } from "./api.js";
import { persistedObjectFields, text, type ExactOptionalProperties } from "./common.js";
import { customFieldsSchema } from "./fields.js";
import { accessPermissionSchema } from "./role-access.js";
import { RECENT_ITEM_LIMIT, recentItemReferenceSchema } from "./recent-items.js";

const userDetailsSchema = z.object({
  name: text().meta({
    title: "Name",
    fieldType: "text",
    required: true,
    isProtected: false,
  }),
  email: z.email().trim().meta({
    title: "Email",
    fieldType: "text",
    inputType: "email",
    required: true,
    isProtected: false,
  }),
  status: text()
    .nullable()
    .meta({
      title: "Status",
      fieldType: "select",
      required: true,
      nullable: true,
      isProtected: false,
      options: [
        { value: "pending_invitation", label: "Pending invitation" },
        { value: "awaiting_review", label: "Awaiting review" },
        { value: "active", label: "Active" },
        { value: "inactive", label: "Inactive" },
        { value: "suspended", label: "Suspended" },
      ],
    }),
  role: text().meta({
    title: "Role",
    fieldType: "select",
    required: true,
    isProtected: true,
    options: [],
  }),
  colorMode: z
    .enum(["system", "light", "dark"])
    .default("system")
    .meta({
      title: "Color mode",
      fieldType: "select",
      required: true,
      isProtected: false,
      options: [
        { value: "system", label: "Use system setting" },
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
      ],
    }),
});

const userProfileSchema = userDetailsSchema.extend({
  customFields: customFieldsSchema,
});

export const userSchema = userProfileSchema.extend({
  ...persistedObjectFields,
  recentItems: z.array(recentItemReferenceSchema).max(RECENT_ITEM_LIMIT).default([]),
  emailVerified: z.boolean().default(false),
  banned: z.boolean().default(false),
  banReason: z.string().nullable().default(null),
  banExpires: z.iso.datetime().nullable().default(null),
});

export const userListResponseSchema = paginate(userSchema);
export const userDetailResponseSchema = z.object({ user: userSchema });

export const userNamesResponseSchema = z.object({
  users: z.array(z.object({ id: text(), name: text() })),
});

export const userCreateSchema = userProfileSchema;

export const userUpdateSchema = userCreateSchema.partial();

export const userBanRequestSchema = z.object({
  banExpires: z.iso.datetime().nullable(),
  banReason: z.string().trim().max(1000).nullable(),
});

export const userDeleteRequestSchema = z.object({ userIds: z.array(text()).min(1).max(100) });
export const userDeleteResponseSchema = z.object({ deleted: z.array(text()) });

export type UserCreateInput = ExactOptionalProperties<z.input<typeof userCreateSchema>>;
export type UserUpdateInput = ExactOptionalProperties<z.input<typeof userUpdateSchema>>;
export type UserUpdateRequest = z.input<typeof userUpdateSchema>;
export type UserBanRequest = ExactOptionalProperties<z.input<typeof userBanRequestSchema>>;
export type UserDeleteRequest = ExactOptionalProperties<z.input<typeof userDeleteRequestSchema>>;
export const sessionSchema = z.discriminatedUnion("authenticated", [
  z.object({
    authenticated: z.literal(false),
  }),
  z.object({
    authenticated: z.literal(true),
    user: userSchema
      .pick({
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        role: true,
        colorMode: true,
      })
      .extend({
        access: z.array(accessPermissionSchema),
      }),
  }),
]);

export type User = z.infer<typeof userSchema>;
export type UserCreate = z.infer<typeof userProfileSchema>;
export type Session = z.infer<typeof sessionSchema>;
