import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";
import { QueryBuilder } from "../QueryBuilder";
import { Banner } from "../../models/Banner";

const parseObjectId = (val: any): ObjectId | null => {
  if (!val) return null;
  if (val instanceof ObjectId) return val;
  if (val.$oid && ObjectId.isValid(val.$oid)) return new ObjectId(val.$oid);
  if (typeof val === "string" && ObjectId.isValid(val)) return new ObjectId(val);
  return null;
};

const parseDate = (val: any): Date => {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (val.$date) return new Date(val.$date);
  return new Date(val);
};

export const bannerSeeder = async () => {
  const filePath = path.join(__dirname, "../data/banners.json");
  const rawData = fs.readFileSync(filePath, "utf8");
  const parsedData = JSON.parse(rawData);

  const qb = new QueryBuilder<Banner>("banners");

  let insertedCount = 0;
  let updatedCount = 0;

  for (const item of parsedData) {
    const { _id, ...rest } = item;

    const bannerDoc: Banner = {
      ...rest,
      background: rest.background
        ? {
            ...rest.background,
            imageUrl: parseObjectId(rest.background.imageUrl)
          }
        : undefined,
      isActive: rest.isActive !== undefined ? Boolean(rest.isActive) : true,
      isDeleted: false,
      createdAt: parseDate(rest.createdAt),
      updatedAt: parseDate(rest.updatedAt)
    };

    const existing = await qb.findOne({
      internalName: bannerDoc.internalName,
      isDeleted: { $ne: true }
    });

    if (existing && existing._id) {
      await qb.updateById(existing._id, {
        ...bannerDoc,
        createdAt: existing.createdAt || bannerDoc.createdAt,
        updatedAt: new Date()
      });
      updatedCount++;
    } else {
      await qb.insertOne(bannerDoc);
      insertedCount++;
    }
  }

  console.log(`✅ Banners seeded. Inserted: ${insertedCount}, Updated: ${updatedCount}`);
};
