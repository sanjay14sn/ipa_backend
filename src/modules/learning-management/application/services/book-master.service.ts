import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Program } from "@academic-catalog/infrastructure/persistence/program.model";
import { Level } from "@academic-catalog/infrastructure/persistence/level.model";
import { LearningBookRepository } from "../../infrastructure/repositories/learning-book.repository";
import {
  CreateLearningBookDto,
  UpdateLearningBookDto,
} from "../dtos/create-learning-book.dto";

@Injectable()
export class BookMasterService {
  constructor(private readonly books: LearningBookRepository) {}

  async list(includeInactive = true) {
    const rows = await this.books.findAllWithChapters({
      activeOnly: !includeInactive,
    });
    return Promise.all(rows.map((row) => this.toBookResponse(row)));
  }

  async getById(id: number) {
    const row = await this.books.findByIdWithChapters(id);
    if (!row) throw new NotFoundException("Book not found");
    return this.toBookResponse(row);
  }

  async create(dto: CreateLearningBookDto, adminId: number) {
    this.validatePages(dto.totalPages, dto.chapters ?? []);
    await this.assertProgramLevel(dto.programId, dto.levelId);

    const book = await this.books.create({
      title: dto.title.trim(),
      programId: dto.programId,
      levelId: dto.levelId,
      subject: dto.subject.trim(),
      totalPages: dto.totalPages,
      description: dto.description?.trim() ?? null,
      isActive: dto.isActive ?? true,
      createdBy: adminId,
      updatedBy: adminId,
    } as any);

    if (dto.chapters?.length) {
      await this.books.replaceChapters(
        book.id,
        dto.chapters.map((chapter, index) => ({
          title: chapter.title.trim(),
          pageFrom: chapter.pageFrom,
          pageTo: chapter.pageTo,
          sortOrder: chapter.sortOrder ?? index,
        })),
      );
    }

    return this.getById(book.id);
  }

  async update(id: number, dto: UpdateLearningBookDto, adminId: number) {
    const existing = await this.books.findById(id);
    if (!existing) throw new NotFoundException("Book not found");
    this.validatePages(dto.totalPages, dto.chapters ?? []);
    await this.assertProgramLevel(dto.programId, dto.levelId);

    await this.books.update(
      { id },
      {
        title: dto.title.trim(),
        programId: dto.programId,
        levelId: dto.levelId,
        subject: dto.subject.trim(),
        totalPages: dto.totalPages,
        description: dto.description?.trim() ?? null,
        isActive: dto.isActive ?? existing.isActive,
        updatedBy: adminId,
      } as any,
    );

    await this.books.replaceChapters(
      id,
      (dto.chapters ?? []).map((chapter, index) => ({
        title: chapter.title.trim(),
        pageFrom: chapter.pageFrom,
        pageTo: chapter.pageTo,
        sortOrder: chapter.sortOrder ?? index,
      })),
    );

    return this.getById(id);
  }

  async deactivate(id: number, adminId: number) {
    const existing = await this.books.findById(id);
    if (!existing) throw new NotFoundException("Book not found");
    await this.books.update({ id }, { isActive: false, updatedBy: adminId } as any);
    return { id, isActive: false };
  }

  async activate(id: number, adminId: number) {
    const existing = await this.books.findById(id);
    if (!existing) throw new NotFoundException("Book not found");
    await this.books.update({ id }, { isActive: true, updatedBy: adminId } as any);
    return { id, isActive: true };
  }

  async remove(id: number) {
    const existing = await this.books.findById(id);
    if (!existing) throw new NotFoundException("Book not found");
    const usage = await this.books.countAssignmentsForBook(id);
    if (usage > 0) {
      throw new BadRequestException(
        "Book has assignments and cannot be deleted. Deactivate it instead.",
      );
    }
    await this.books.destroy({ id });
    return { id, deleted: true };
  }

  async listCatalogForFranchise(filters?: { levelId?: number; search?: string }) {
    const rows = filters?.levelId
      ? await this.books.findActiveByLevel(filters.levelId)
      : await this.books.searchActive(filters?.search);
    return Promise.all(rows.map((row) => this.toBookResponse(row)));
  }

  private validatePages(
    totalPages: number,
    chapters: Array<{ pageFrom: number; pageTo: number }>,
  ) {
    for (const chapter of chapters) {
      if (chapter.pageFrom > chapter.pageTo) {
        throw new BadRequestException("Chapter pageFrom cannot exceed pageTo");
      }
      if (chapter.pageTo > totalPages) {
        throw new BadRequestException("Chapter pages exceed book total pages");
      }
    }
  }

  private async assertProgramLevel(programId: number, levelId: number) {
    const program = await Program.findByPk(programId, {
      attributes: ["id"],
    });
    if (!program) throw new BadRequestException("Program not found");
    const level = await Level.findByPk(levelId, {
      attributes: ["id", "programId"],
    });
    if (!level) throw new BadRequestException("Level not found");
    if (level.programId !== programId) {
      throw new BadRequestException("Level does not belong to the selected program");
    }
  }

  private async toBookResponse(row: any) {
    const [program, level] = await Promise.all([
      Program.findByPk(row.programId, { attributes: ["id", "name", "code"] }),
      Level.findByPk(row.levelId, { attributes: ["id", "name", "code"] }),
    ]);
    return {
      id: row.id,
      title: row.title,
      programId: row.programId,
      programName: program?.name ?? null,
      programCode: program?.code ?? null,
      levelId: row.levelId,
      levelName: level?.name ?? null,
      levelCode: level?.code ?? null,
      subject: row.subject,
      totalPages: row.totalPages,
      description: row.description,
      isActive: row.isActive,
      chapters: (row.chapters ?? []).map((chapter: any) => ({
        id: chapter.id,
        title: chapter.title,
        pageFrom: chapter.pageFrom,
        pageTo: chapter.pageTo,
        sortOrder: chapter.sortOrder,
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
