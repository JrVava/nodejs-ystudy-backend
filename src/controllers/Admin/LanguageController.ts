import { JsonController, Post, Get, Body, Param, QueryParam, HttpError, UseBefore, Delete, Put } from "routing-controllers";
import { ObjectId } from "mongodb";
import { QueryBuilder } from "../../database/QueryBuilder";
import { AdminMiddleware } from "../../middleware/AdminMiddleware";
import logger from "../../utils/logger";
import { encrypt, decrypt } from "../../utils/crypto";
import { Language } from "../../models/Language";

@JsonController("/languages")
@UseBefore(AdminMiddleware)
export class LanguageController {

    @Post("/add")
    async addLanguage(@Body() body: any) {
        try {
            let decryptedBody: any = body;
            if (body && body.data) {
                try {
                    decryptedBody = decrypt(body.data);
                } catch {
                    decryptedBody = body;
                }
            }

            if (!decryptedBody.name || decryptedBody.name.trim() === "") {
                throw new HttpError(400, "Language name is required");
            }

            if (!decryptedBody.code || decryptedBody.code.trim() === "") {
                throw new HttpError(400, "Language code is required");
            }

            const name = decryptedBody.name.trim();
            const code = decryptedBody.code.trim().toLowerCase();

            const languageDB = new QueryBuilder<Language>("languages");

            // Check duplicate code
            const existingCode = await languageDB.findOne({
                code: { $regex: new RegExp(`^${code}$`, "i") },
                isDeleted: { $ne: true }
            });

            if (existingCode) {
                throw new HttpError(400, `Language with code '${code}' already exists`);
            }

            // If new language is marked default, unset default on other languages
            if (decryptedBody.isDefault === true) {
                await languageDB.updateMany(
                    { isDeleted: { $ne: true } },
                    { $set: { isDefault: false, updatedAt: new Date() } }
                );
            }

            const newLanguage: Language = {
                name,
                code,
                nativeName: decryptedBody.nativeName ? String(decryptedBody.nativeName).trim() : undefined,
                direction: decryptedBody.direction === "rtl" ? "rtl" : "ltr",
                isDefault: decryptedBody.isDefault !== undefined ? Boolean(decryptedBody.isDefault) : false,
                status: decryptedBody.status !== undefined ? Boolean(decryptedBody.status) : true,
                isDeleted: false,
                createdAt: new Date(),
                updatedAt: new Date()
            };

            const result = await languageDB.insertOne(newLanguage);

            return {
                data: encrypt({
                    success: true,
                    message: "Language added successfully",
                    languageId: result.insertedId.toString()
                })
            };
        } catch (error: any) {
            logger.error(`[LanguageController:addLanguage] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, error.message || "Internal server error");
        }
    }

    @Get("/pagination")
    async listLanguages(
        @QueryParam("page") page: number = 1,
        @QueryParam("limit") limit: number = 10,
        @QueryParam("field") field: string = "createdAt",
        @QueryParam("sort") sort: string = "desc",
        @QueryParam("search") search?: string,
        @QueryParam("status") status?: string
    ) {
        try {
            const languageDB = new QueryBuilder<Language>("languages");

            const filter: any = { isDeleted: { $ne: true } };

            if (status !== undefined && status !== "") {
                filter.status = status === "true" || status === "1";
            }

            if (search && search.trim() !== "") {
                const term = search.trim();
                const regex = { $regex: term, $options: "i" };
                filter.$or = [
                    { name: regex },
                    { code: regex },
                    { nativeName: regex }
                ];
            }

            const sortOrder = sort.toLowerCase() === "asc" ? 1 : -1;
            const sortOptions: any = { [field]: sortOrder };
            const results = await languageDB.paginate(filter, Number(page), Number(limit), sortOptions);

            return {
                data: encrypt({
                    success: true,
                    total: results.total,
                    page: results.page,
                    totalPages: results.totalPages,
                    data: results.data.map(item => ({
                        _id: item._id?.toString(),
                        name: item.name,
                        code: item.code,
                        nativeName: item.nativeName || "",
                        direction: item.direction || "ltr",
                        isDefault: item.isDefault !== undefined ? Boolean(item.isDefault) : false,
                        status: item.status !== undefined ? Boolean(item.status) : true,
                        createdAt: item.createdAt,
                        updatedAt: item.updatedAt
                    }))
                })
            };
        } catch (error: any) {
            logger.error(`[LanguageController:listLanguages] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, error.message || "Internal server error");
        }
    }

    @Get("/list")
    async getAllLanguages() {
        try {
            const languageDB = new QueryBuilder<Language>("languages");

            const languages = await languageDB.find(
                { isDeleted: { $ne: true }, status: true },
                {
                    projection: {
                        name: 1,
                        code: 1,
                        nativeName: 1,
                        direction: 1,
                        isDefault: 1,
                        status: 1
                    }
                }
            );

            return {
                data: encrypt({
                    success: true,
                    data: languages.map(lang => ({
                        _id: lang._id?.toString(),
                        name: lang.name,
                        code: lang.code,
                        nativeName: lang.nativeName || "",
                        direction: lang.direction || "ltr",
                        isDefault: lang.isDefault !== undefined ? Boolean(lang.isDefault) : false,
                        status: lang.status !== undefined ? Boolean(lang.status) : true
                    }))
                })
            };
        } catch (error: any) {
            logger.error(`[LanguageController:getAllLanguages] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, error.message || "Internal server error");
        }
    }

    @Get("/all-list")
    async getAllLanguagesAlias() {
        return this.getAllLanguages();
    }

    @Get("/edit/:id")
    async getLanguageById(@Param("id") id: string) {
        try {
            let objId: ObjectId;
            try {
                objId = new ObjectId(id);
            } catch {
                throw new HttpError(400, "Invalid language ID format");
            }

            const languageDB = new QueryBuilder<Language>("languages");
            const language = await languageDB.findOne({ _id: objId, isDeleted: { $ne: true } });

            if (!language) {
                throw new HttpError(404, "Language not found");
            }

            return {
                data: encrypt({
                    success: true,
                    data: {
                        ...language,
                        _id: language._id?.toString()
                    }
                })
            };
        } catch (error: any) {
            logger.error(`[LanguageController:getLanguageById] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, error.message || "Internal server error");
        }
    }

    @Post("/update/:id")
    async updateLanguage(
        @Param("id") id: string,
        @Body() body: any
    ) {
        try {
            let decryptedBody: any = body;
            if (body && body.data) {
                try {
                    decryptedBody = decrypt(body.data);
                } catch {
                    decryptedBody = body;
                }
            }

            let objId: ObjectId;
            try {
                objId = new ObjectId(id);
            } catch {
                throw new HttpError(400, "Invalid language ID format");
            }

            const languageDB = new QueryBuilder<Language>("languages");
            const existing = await languageDB.findOne({ _id: objId, isDeleted: { $ne: true } });

            if (!existing) {
                throw new HttpError(404, "Language not found");
            }

            const updateFields: any = { updatedAt: new Date() };

            if (decryptedBody.name !== undefined) {
                if (String(decryptedBody.name).trim() === "") {
                    throw new HttpError(400, "Language name cannot be empty");
                }
                updateFields.name = String(decryptedBody.name).trim();
            }

            if (decryptedBody.code !== undefined) {
                const code = String(decryptedBody.code).trim().toLowerCase();
                if (code === "") {
                    throw new HttpError(400, "Language code cannot be empty");
                }
                const duplicateCode = await languageDB.findOne({
                    _id: { $ne: objId },
                    code: { $regex: new RegExp(`^${code}$`, "i") },
                    isDeleted: { $ne: true }
                });
                if (duplicateCode) {
                    throw new HttpError(400, `Language with code '${code}' already exists`);
                }
                updateFields.code = code;
            }

            if (decryptedBody.nativeName !== undefined) {
                updateFields.nativeName = String(decryptedBody.nativeName).trim();
            }

            if (decryptedBody.direction !== undefined) {
                updateFields.direction = decryptedBody.direction === "rtl" ? "rtl" : "ltr";
            }

            if (decryptedBody.isDefault !== undefined) {
                const isDefault = Boolean(decryptedBody.isDefault);
                updateFields.isDefault = isDefault;
                if (isDefault) {
                    await languageDB.updateMany(
                        { _id: { $ne: objId }, isDeleted: { $ne: true } },
                        { $set: { isDefault: false, updatedAt: new Date() } }
                    );
                }
            }

            if (decryptedBody.status !== undefined) {
                updateFields.status = Boolean(decryptedBody.status);
            }

            await languageDB.updateOne({ _id: objId }, { $set: updateFields });

            return {
                data: encrypt({
                    success: true,
                    message: "Language updated successfully"
                })
            };
        } catch (error: any) {
            logger.error(`[LanguageController:updateLanguage] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, error.message || "Internal server error");
        }
    }

    @Put("/update/:id")
    async updateLanguagePut(
        @Param("id") id: string,
        @Body() body: any
    ) {
        return this.updateLanguage(id, body);
    }

    @Post("/update-status/:id")
    async updateStatus(
        @Param("id") id: string,
        @Body({ required: false }) body?: any
    ) {
        try {
            let objId: ObjectId;
            try {
                objId = new ObjectId(id);
            } catch {
                throw new HttpError(400, "Invalid language ID format");
            }

            let decryptedBody: any = {};
            if (body) {
                if (body.data) {
                    try {
                        decryptedBody = decrypt(body.data);
                    } catch {
                        decryptedBody = body;
                    }
                } else {
                    decryptedBody = body;
                }
            }

            const languageDB = new QueryBuilder<Language>("languages");
            const existing = await languageDB.findOne({ _id: objId, isDeleted: { $ne: true } });

            if (!existing) {
                throw new HttpError(404, "Language not found");
            }

            const newStatus = decryptedBody.status !== undefined ? Boolean(decryptedBody.status) : !existing.status;

            await languageDB.updateOne(
                { _id: objId },
                { $set: { status: newStatus, updatedAt: new Date() } }
            );

            return {
                data: encrypt({
                    success: true,
                    message: "Status updated successfully",
                    status: newStatus
                })
            };
        } catch (error: any) {
            logger.error(`[LanguageController:updateStatus] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, error.message || "Internal server error");
        }
    }

    @Delete("/delete/:id")
    async deleteLanguage(@Param("id") id: string) {
        try {
            let objId: ObjectId;
            try {
                objId = new ObjectId(id);
            } catch {
                throw new HttpError(400, "Invalid language ID format");
            }

            const languageDB = new QueryBuilder<Language>("languages");
            const existing = await languageDB.findOne({ _id: objId, isDeleted: { $ne: true } });

            if (!existing) {
                throw new HttpError(404, "Language not found");
            }

            if (existing.isDefault) {
                throw new HttpError(400, "Cannot delete default language");
            }

            const result = await languageDB.updateOne(
                { _id: objId, isDeleted: { $ne: true } },
                { $set: { isDeleted: true, updatedAt: new Date() } }
            );

            if (result.matchedCount === 0) {
                throw new HttpError(404, "Language not found");
            }

            return {
                data: encrypt({
                    success: true,
                    message: "Language deleted successfully"
                })
            };
        } catch (error: any) {
            logger.error(`[LanguageController:deleteLanguage] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, error.message || "Internal server error");
        }
    }
}

// Alias for singular /language
@JsonController("/language")
@UseBefore(AdminMiddleware)
export class LanguageSingularController extends LanguageController { }
