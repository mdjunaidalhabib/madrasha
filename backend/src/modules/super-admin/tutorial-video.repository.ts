import { Prisma } from "@prisma/client";
import { prisma } from "../../shared/database/prisma";

const ORDER: Prisma.TutorialVideoOrderByWithRelationInput[] = [{ sortOrder: "asc" }, { id: "asc" }];

export class TutorialVideoRepository {
  findMany() {
    return prisma.tutorialVideo.findMany({ orderBy: ORDER });
  }

  findActive() {
    return prisma.tutorialVideo.findMany({ where: { isActive: true }, orderBy: ORDER });
  }

  findById(id: number) {
    return prisma.tutorialVideo.findUnique({ where: { id } });
  }

  findMaxSortOrder() {
    return prisma.tutorialVideo.aggregate({ _max: { sortOrder: true } });
  }

  create(data: Prisma.TutorialVideoCreateInput) {
    return prisma.tutorialVideo.create({ data });
  }

  update(id: number, data: Prisma.TutorialVideoUpdateInput) {
    return prisma.tutorialVideo.update({ where: { id }, data });
  }

  delete(id: number) {
    return prisma.tutorialVideo.delete({ where: { id } });
  }

  findAllIds() {
    return prisma.tutorialVideo.findMany({ select: { id: true } });
  }

  async reorder(orderedIds: number[]) {
    await prisma.$transaction(
      orderedIds.map((id, index) => prisma.tutorialVideo.update({ where: { id }, data: { sortOrder: index } })),
    );
  }
}

export const tutorialVideoRepository = new TutorialVideoRepository();
