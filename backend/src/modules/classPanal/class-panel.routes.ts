import { Router } from "express";
import {
  getAcademicReferences,
  renumberAcademicIds,
  getDivisions,
  addDivision,
  duplicateDivision,
  duplicateClass,
  duplicateSubject,
  deleteDivision,
  updateDivision,
  reorderDivisions,
  getClasses,
  addClass,
  updateClass,
  deleteClass,
  reorderClasses,
  getRegistrationBlocks,
  updateRegistrationBlock,
  updateRegistrationBlocks,
  addRegistrationExtraBlock,
  deleteRegistrationExtraBlock,
  getSubjects,
  updateMiyariSubjects,
  updateOptionalSubjects,
  reorderSubjects,
  addSubject,
  updateSubject,
  getSubjectDeleteInfo,
  deleteSubject,
} from "./class-panel.controller";

import { tenantMiddleware } from "../../shared/middleware/tenant.middleware";
import { authMiddleware } from "../../shared/middleware/auth.middleware";
import { rbacMiddleware } from "../../shared/middleware/rbac.middleware";

const router = Router();

router.use(tenantMiddleware, authMiddleware);
router.get("/academic-references", getAcademicReferences);

// GET routes are deliberately left ungated - they're consumed as dropdown/
// reference data by many unrelated pages (admission, attendance, fee,
// reports, routine...) across every role, not just this settings screen.
// Only the mutating endpoints are restricted.
const manage = rbacMiddleware("talimat.manage");

// Re-lay division/class/book IDs (local_no) so they follow the current serial.
router.put("/academic-references/renumber", manage, renumberAcademicIds);

/* =========================
   DIVISIONS
========================= */
router.get("/madrasa-divisions", getDivisions);

router.post("/madrasa-divisions", manage, addDivision);

router.put("/madrasa-divisions/reorder", manage, reorderDivisions);

router.post("/madrasa-divisions/:id/duplicate", manage, duplicateDivision);

router.put("/madrasa-divisions/:id", manage, updateDivision);

router.delete("/madrasa-divisions/:id", manage, deleteDivision);

/* =========================
   CLASSES
========================= */
router.get("/madrasa-classes", getClasses);

router.post("/madrasa-classes", manage, addClass);

router.put("/madrasa-classes/reorder", manage, reorderClasses);

router.post("/madrasa-classes/:id/duplicate", manage, duplicateClass);

// Per-class student registration-number blocks (e.g. 1-50, 51-100).
router.get("/madrasa-classes/registration-blocks", getRegistrationBlocks);

// Bulk save (cascaded layout) - must stay above "/madrasa-classes/:id".
router.put("/madrasa-classes/registration-blocks", manage, updateRegistrationBlocks);

// অতিরিক্ত ব্লক (extra ranges once a class's main block is full).
router.post("/madrasa-classes/:classId/registration-blocks/extra", manage, addRegistrationExtraBlock);
router.delete("/madrasa-classes/registration-blocks/extra/:id", manage, deleteRegistrationExtraBlock);

router.put("/madrasa-classes/:classId/registration-block", manage, updateRegistrationBlock);

router.put("/madrasa-classes/:id", manage, updateClass);

router.delete("/madrasa-classes/:id", manage, deleteClass);

/* =========================
   BOOKS
========================= */
router.get("/madrasa-books", getSubjects);

router.post("/madrasa-books", manage, addSubject);

router.put("/madrasa-books/miyari", manage, updateMiyariSubjects);
router.put("/madrasa-books/optional", manage, updateOptionalSubjects);

router.put("/madrasa-books/reorder", manage, reorderSubjects);

router.post("/madrasa-books/:id/duplicate", manage, duplicateSubject);

router.put("/madrasa-books/:id", manage, updateSubject);

router.get("/madrasa-books/:id/delete-info", getSubjectDeleteInfo);

router.delete("/madrasa-books/:id", manage, deleteSubject);

export default router;
