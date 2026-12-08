import { JsonController, Post, Get, Body, QueryParams, Req, HttpError } from "routing-controllers";
import { ObjectId } from "mongodb";
import { QueryBuilder } from "../../database/QueryBuilder";
import logger from "../../utils/logger";
import { encrypt, decrypt } from "../../utils/crypto";
import { Course } from "../../models/Course";
import { Subject } from "../../models/Subject";
import { StudyRoute } from "../../models/StudyRoute";
import { getFullImageUrl } from "../../utils/mediaUtils";

@JsonController("/frontend/study-filter")
export class FrontendStudyFilterController {

    @Post("/")
    async filterCoursesPost(
        @Req() req: any,
        @Body() body: any
    ) {
        return this.handleFilter(req, body);
    }

    @Get("/")
    async filterCoursesGet(
        @Req() req: any,
        @QueryParams() query: any
    ) {
        return this.handleFilter(req, query);
    }

    private async handleFilter(req: any, rawInput: any) {
        try {
            // Support both encrypted and plain JSON payloads
            let payload = rawInput || {};
            if (rawInput && rawInput.data) {
                try {
                    payload = decrypt(rawInput.data);
                } catch {
                    payload = rawInput;
                }
            }

            const safeObjectId = (val: any): ObjectId | null => {
                if (!val) return null;
                if (val instanceof ObjectId) return val;
                if (typeof val === "string") {
                    const clean = val.trim();
                    if (/^[0-9a-fA-F]{24}$/.test(clean)) {
                        return new ObjectId(clean);
                    }
                }
                return null;
            };

            const courseDB = new QueryBuilder<Course>("courses");
            const subjectDB = new QueryBuilder<Subject>("subjects");
            const studyRouteDB = new QueryBuilder<StudyRoute>("study_routes");

            const target = (payload.requireCollection || "").toLowerCase().trim();
            const isRoute = target === "routes" || target === "route";

            // Build filter for courses
            const courseFilter: any = { status: { $ne: false }, isDeleted: { $ne: true } };
            let hasCourseFilters = false;

            if (payload.subject && payload.subject !== "Any subject") {
                const id = safeObjectId(payload.subject);
                if (id) {
                    courseFilter.$or = [{ subjects: id }, { subject: id }];
                    hasCourseFilters = true;
                }
            }

            if (payload.qualification && payload.qualification !== "Any qualification") {
                const id = safeObjectId(payload.qualification);
                if (id) {
                    courseFilter.qualifications = id;
                    hasCourseFilters = true;
                }
            }

            if (payload.mode && payload.mode !== "Any mode") {
                const id = safeObjectId(payload.mode);
                if (id) {
                    courseFilter.modeType = id;
                    hasCourseFilters = true;
                }
            }

            if (payload.location && payload.location !== "Any location") {
                const id = safeObjectId(payload.location);
                if (id) {
                    courseFilter.locations = id;
                    hasCourseFilters = true;
                }
            }

            if (payload.duration && payload.duration !== "Any duration") {
                const id = safeObjectId(payload.duration);
                if (id) {
                    courseFilter.durations = id;
                    hasCourseFilters = true;
                }
            }

            if (payload.route && payload.route !== "Any route") {
                const id = safeObjectId(payload.route);
                if (id) {
                    courseFilter.routes = id;
                    hasCourseFilters = true;
                }
            }

            if (payload.funding && payload.funding !== "Any funding") {
                const id = safeObjectId(payload.funding);
                if (id) {
                    courseFilter.fundings = id;
                    hasCourseFilters = true;
                }
            }

            // Keyword filter applies to subject and route (title and description)
            const keyword = (payload.keyword || payload.keyword_search || "").trim();

            let data: any[] = [];

            if (isRoute) {
                // Route page -> return study routes
                const routeQuery: any = { status: { $ne: false }, isDeleted: { $ne: true } };

                if (hasCourseFilters) {
                    const courses = await courseDB.find(courseFilter, { projection: { routes: 1 } });
                    const routeIds = new Set<string>();
                    courses.forEach((c: any) => {
                        if (c.routes && Array.isArray(c.routes)) {
                            c.routes.forEach((id: any) => routeIds.add(id.toString()));
                        }
                    });

                    if (routeIds.size === 0) {
                        return {
                            data: encrypt({
                                success: true,
                                data: []
                            })
                        };
                    }

                    routeQuery._id = { $in: Array.from(routeIds).map(id => new ObjectId(id)) };
                }

                if (keyword) {
                    const kwRegex = { $regex: keyword, $options: "i" };
                    routeQuery.$or = [
                        { title: kwRegex },
                        { description: kwRegex }
                    ];
                }

                const routes = await studyRouteDB.find(routeQuery);
                data = routes.map(r => ({
                    _id: r._id?.toString(),
                    title: r.title,
                    description: r.description,
                    slug: r.slug,
                    link: r.link
                }));
            } else {
                // Subject page -> return subjects
                const subjectQuery: any = { status: { $ne: false }, isDeleted: { $ne: true } };

                if (hasCourseFilters) {
                    const courses = await courseDB.find(courseFilter, { projection: { subjects: 1, subject: 1 } });
                    const subjectIds = new Set<string>();
                    courses.forEach((c: any) => {
                        if (c.subjects && Array.isArray(c.subjects)) {
                            c.subjects.forEach((id: any) => subjectIds.add(id.toString()));
                        }
                        if (c.subject) {
                            if (Array.isArray(c.subject)) {
                                c.subject.forEach((id: any) => subjectIds.add(id.toString()));
                            } else {
                                subjectIds.add(c.subject.toString());
                            }
                        }
                    });

                    if (subjectIds.size === 0) {
                        return {
                            data: encrypt({
                                success: true,
                                data: []
                            })
                        };
                    }

                    subjectQuery._id = { $in: Array.from(subjectIds).map(id => new ObjectId(id)) };
                }

                if (keyword) {
                    const kwRegex = { $regex: keyword, $options: "i" };
                    subjectQuery.$or = [
                        { title: kwRegex },
                        { description: kwRegex }
                    ];
                }

                const subjects = await subjectDB.find(subjectQuery);
                data = subjects.map((s) => {
                    const slugVal = s.slug || s.title?.toLowerCase()?.trim().replace(/\s+/g, "-") || "";
                    return {
                        _id: s._id?.toString(),
                        title: s.title,
                        description: s.description || "",
                        link: `/degrees/${slugVal.replace(/^\//, "")}`
                    };
                });
            }

            return {
                data: encrypt({
                    success: true,
                    data
                })
            };
        } catch (error) {
            logger.error(`[FrontendStudyFilterController:handleFilter] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, "Internal server error");
        }
    }

    @Post("/subject-courses")
    async getSubjectsAndCourses(
        @Req() req: any,
        @Body() body: any
    ) {
        try {
            console.log("jhjkhdfkhk")
            let payload = body || {};
            if (body && body.data) {
                try {
                    payload = decrypt(body.data);
                } catch {
                    payload = body;
                }
            }

            const parseObjectId = (val: any): ObjectId | null => {
                if (!val) return null;
                if (val instanceof ObjectId) return val;
                if (typeof val === "string") {
                    const clean = val.trim();
                    if (/^[0-9a-fA-F]{24}$/.test(clean)) {
                        return new ObjectId(clean);
                    }
                }
                return null;
            };

            const rawSubjectId = payload.subjectId ?? payload.subject;

            const subjectDB = new QueryBuilder<Subject>("subjects");
            const courseDB = new QueryBuilder<Course>("courses");

            // 1. Fetch all active subjects
            const subjectsList = await subjectDB.find(
                { status: { $ne: false }, isDeleted: { $ne: true } },
                { projection: { createdAt: 0, updatedAt: 0, isDeleted: 0 } }
            );

            const mappedSubjects = await Promise.all(subjectsList.map(async (s) => {
                const slugVal = s.slug || s.title?.toLowerCase()?.trim().replace(/\s+/g, "-") || "";
                const item: any = {
                    _id: s._id?.toString(),
                    title: s.title,
                };
                return item;
            }));

            // 2. Fetch courses based on subjectId
            let coursesList: any[] = [];
            const normalizedSubjectId = rawSubjectId !== undefined && rawSubjectId !== null ? String(rawSubjectId).trim() : "";
            const hasSubjectFilter =
                normalizedSubjectId !== "" &&
                normalizedSubjectId !== "Any subject" &&
                normalizedSubjectId !== "all";

            const courseProjection = {
                title: 1,
                shortDescription: 1,
                longDescription: 1,
                slug: 1,
                badges: 1,
                entryRequirement: 1,
                image: 1
            };

            if (hasSubjectFilter) {
                const subjectObjId = parseObjectId(rawSubjectId);
                if (subjectObjId) {
                    coursesList = await courseDB.find(
                        {
                            status: { $ne: false },
                            isDeleted: { $ne: true },
                            $or: [{ subjects: subjectObjId }, { subject: subjectObjId }]
                        },
                        { projection: courseProjection }
                    );
                }
            } else {
                coursesList = await courseDB.find(
                    {
                        status: { $ne: false },
                        isDeleted: { $ne: true }
                    },
                    { projection: courseProjection }
                );
            }

            const mappedCourses = await Promise.all(coursesList.map(async (c: any) => ({
                title: c.title || "",
                description: c.shortDescription || c.longDescription || "",
                slug: c.slug || "",
                badges: c.badges || [],
                entryRequirement: c.entryRequirement || [],
                fullImageUrl: c.image ? await getFullImageUrl(c.image, req) : null
            })));

            return {
                data: encrypt({
                    success: true,
                    data: {
                        subjects: mappedSubjects,
                        courses: mappedCourses
                    }
                })
            };
        } catch (error) {
            logger.error(`[FrontendStudyFilterController:getSubjectsAndCourses] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, "Internal server error");
        }
    }

    @Post("/route-courses")
    async getRoutesAndCourses(
        @Req() req: any,
        @Body() body: any
    ) {
        try {
            let payload = body || {};
            if (body && body.data) {
                try {
                    payload = decrypt(body.data);
                } catch {
                    payload = body;
                }
            }

            const parseObjectId = (val: any): ObjectId | null => {
                if (!val) return null;
                if (val instanceof ObjectId) return val;
                if (typeof val === "string") {
                    const clean = val.trim();
                    if (/^[0-9a-fA-F]{24}$/.test(clean)) {
                        return new ObjectId(clean);
                    }
                }
                return null;
            };

            const rawRouteId = payload.routeId ?? payload.route;

            const studyRouteDB = new QueryBuilder<StudyRoute>("study_routes");
            const courseDB = new QueryBuilder<Course>("courses");

            // 1. Fetch all active routes (_id and title only)
            const routesList = await studyRouteDB.find(
                { status: { $ne: false }, isDeleted: { $ne: true } },
                { projection: { title: 1 } }
            );

            const mappedRoutes = routesList.map((r) => ({
                _id: r._id?.toString(),
                title: r.title
            }));

            // 2. Fetch courses based on routeId
            let coursesList: any[] = [];
            const normalizedRouteId = rawRouteId !== undefined && rawRouteId !== null ? String(rawRouteId).trim() : "";
            const hasRouteFilter =
                normalizedRouteId !== "" &&
                normalizedRouteId !== "Any route" &&
                normalizedRouteId !== "all";

            const courseProjection = {
                title: 1,
                shortDescription: 1,
                longDescription: 1,
                slug: 1,
                badges: 1,
                entryRequirement: 1,
                image: 1
            };

            if (hasRouteFilter) {
                const routeObjId = parseObjectId(rawRouteId);
                if (routeObjId) {
                    coursesList = await courseDB.find(
                        {
                            status: { $ne: false },
                            isDeleted: { $ne: true },
                            $or: [{ routes: routeObjId }, { route: routeObjId }]
                        },
                        { projection: courseProjection }
                    );
                }
            } else {
                coursesList = await courseDB.find(
                    {
                        status: { $ne: false },
                        isDeleted: { $ne: true }
                    },
                    { projection: courseProjection }
                );
            }

            const mappedCourses = await Promise.all(coursesList.map(async (c: any) => ({
                title: c.title || "",
                description: c.shortDescription || c.longDescription || "",
                slug: c.slug || "",
                badges: c.badges || [],
                entryRequirement: c.entryRequirement || [],
                fullImageUrl: c.image ? await getFullImageUrl(c.image, req) : null
            })));

            return {
                data: encrypt({
                    success: true,
                    data: {
                        routes: mappedRoutes,
                        courses: mappedCourses
                    }
                })
            };
        } catch (error) {
            logger.error(`[FrontendStudyFilterController:getRoutesAndCourses] Error occurred:`, error);
            if (error instanceof HttpError) throw error;
            throw new HttpError(500, "Internal server error");
        }
    }
}
