import { Inject, Injectable } from "@nestjs/common";
import { Op } from "@sequelize/core";
import { BaseRepository } from "../../../../shared-kernel/repository/base.repository";
import {
  LearningBook,
  LearningBookChapter,
  LearningAssignment,
} from "../../infrastructure/persistence";

@Injectable()
export class LearningBookRepository extends BaseRepository<
  LearningBook,
  number
> {
  constructor(@Inject("SEQUELIZE") sequelize: any) {
    super(LearningBook, sequelize);
  }

  findAllWithChapters(options?: { activeOnly?: boolean }) {
    const where = options?.activeOnly ? { isActive: true } : undefined;
    return (LearningBook as any).findAll({
      where,
      include: [
        {
          model: LearningBookChapter,
          as: "chapters",
          required: false,
        },
      ],
      order: [["title", "ASC"]],
    });
  }

  findByIdWithChapters(id: number) {
    return (LearningBook as any).findByPk(id, {
      include: [
        {
          model: LearningBookChapter,
          as: "chapters",
          required: false,
        },
      ],
    });
  }

  countAssignmentsForBook(bookId: number) {
    return LearningAssignment.count({
      where: { bookId },
    });
  }

  replaceChapters(
    bookId: number,
    chapters: Array<{
      title: string;
      pageFrom: number;
      pageTo: number;
      sortOrder: number;
    }>,
  ) {
    return this.sequelize.transaction(async (transaction) => {
      await LearningBookChapter.destroy({
        where: { bookId },
        transaction,
      });
      if (chapters.length === 0) return [];
      return LearningBookChapter.bulkCreate(
        chapters.map((chapter) => ({ ...chapter, bookId })),
        { transaction },
      );
    });
  }

  findActiveByLevel(levelId: number) {
    return (LearningBook as any).findAll({
      where: { levelId, isActive: true },
      include: [{ model: LearningBookChapter, as: "chapters", required: false }],
      order: [["title", "ASC"]],
    });
  }

  searchActive(title?: string) {
    const where: Record<string, unknown> = { isActive: true };
    if (title?.trim()) {
      where.title = { [Op.iLike]: `%${title.trim()}%` } as any;
    }
    return LearningBook.findAll({
      where: where as any,
      attributes: [
        "id",
        "title",
        "programId",
        "levelId",
        "subject",
        "totalPages",
        "isActive",
      ],
      order: [["title", "ASC"]],
    });
  }
}
