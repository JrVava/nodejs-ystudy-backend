import { ObjectId } from "mongodb";

export interface Language {
    _id?: ObjectId;
    name: string;              // e.g. "English", "Spanish", "French"
    code: string;              // e.g. "en", "es", "fr", "ar"
    nativeName?: string;       // e.g. "English", "Español", "Français"
    direction?: 'ltr' | 'rtl'; // text direction
    isDefault?: boolean;       // default system language
    status?: boolean;          // active / inactive
    isDeleted?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
}
