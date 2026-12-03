import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DialogModule } from 'primeng/dialog';
import { IconFieldModule } from 'primeng/iconfield';
import { InputIconModule } from 'primeng/inputicon';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TabsModule } from 'primeng/tabs';
import { TagModule } from 'primeng/tag';
import { TextareaModule } from 'primeng/textarea';
import { ToggleSwitchModule } from 'primeng/toggleswitch';
import { TooltipModule } from 'primeng/tooltip';
import { Subject, debounceTime } from 'rxjs';

import { errorMessage } from '../../core/api';
import { AuthService } from '../../core/auth.service';
import {
  AdminComment,
  BannedWord,
  COMMENT_STATUS_LABELS,
  COMMUNITY_TYPE_LABELS,
  CommentFilters,
  CommentReport,
  CommentStatus,
  CommunityApi,
  CommunityBan,
  CommunitySettings,
  CommunityType,
  REPORT_REASON_LABELS,
} from '../../core/community-api.service';
import { HaitiDatePipe } from '../../core/format';

type Tab = 'comments' | 'bans' | 'words' | 'settings';

/**
 * Likes et commentaires des joueurs : file de moderation (masquer, valider, epingler,
 * supprimer, repondre au nom de RAF, interdire un joueur), interdictions en cours et
 * reglages globaux (administrateurs seulement). Tout est trace au journal d'audit.
 */
@Component({
  selector: 'admin-community',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    ConfirmDialogModule,
    DialogModule,
    IconFieldModule,
    InputIconModule,
    InputNumberModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    TableModule,
    TabsModule,
    TagModule,
    TextareaModule,
    ToggleSwitchModule,
    TooltipModule,
    HaitiDatePipe,
  ],
  templateUrl: './community.html',
})
export default class CommunityPage {
  private readonly api = inject(CommunityApi);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly auth = inject(AuthService);
  protected readonly isAdmin = this.auth.isAdmin;

  protected readonly tab = signal<Tab>('comments');
  protected readonly statusLabels = COMMENT_STATUS_LABELS;
  protected readonly typeLabels = COMMUNITY_TYPE_LABELS;
  protected readonly reasonLabels: Record<string, string> = REPORT_REASON_LABELS;
  protected readonly statusOptions = (Object.keys(COMMENT_STATUS_LABELS) as CommentStatus[])
    .map((value) => ({ label: COMMENT_STATUS_LABELS[value].label, value }));
  protected readonly typeOptions = (Object.keys(COMMUNITY_TYPE_LABELS) as CommunityType[])
    .map((value) => ({ label: COMMUNITY_TYPE_LABELS[value], value }));
  protected readonly banOptions = [
    { label: '1 jour', value: 1 },
    { label: '3 jours', value: 3 },
    { label: '7 jours', value: 7 },
    { label: '30 jours', value: 30 },
    { label: 'Definitive', value: null },
  ];

  // --- Commentaires
  protected filters: CommentFilters = { status: null, type: null, targetId: null, userId: null, q: '', reported: false };
  protected readonly rows = signal<AdminComment[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected first = 0;
  protected pageSize = 30;
  private readonly typed = new Subject<void>();

  // --- Dialogues
  protected readonly hideTarget = signal<AdminComment | null>(null);
  protected hideNote = '';
  protected readonly banTarget = signal<{ userId: number; name: string | null } | null>(null);
  protected banDays: number | null = 3;
  protected banReason = '';
  protected readonly replyTarget = signal<AdminComment | null>(null);
  protected replyBody = '';
  protected readonly busy = signal(false);

  // --- Signalements et mots interdits
  protected readonly reportsTarget = signal<AdminComment | null>(null);
  protected readonly reports = signal<CommentReport[]>([]);
  protected readonly words = signal<BannedWord[]>([]);
  protected newWord = '';

  // --- Interdictions et reglages
  protected readonly bans = signal<CommunityBan[]>([]);
  protected readonly settings = signal<CommunitySettings | null>(null);
  protected draft: CommunitySettings | null = null;

  constructor() {
    const query = inject(ActivatedRoute).snapshot.queryParamMap;
    const type = query.get('type');
    if (type === 'NEWS' || type === 'QUIZ') {
      this.filters.type = type;
    }
    const targetId = Number(query.get('targetId'));
    if (targetId) {
      this.filters.targetId = targetId;
    }
    const userId = Number(query.get('userId'));
    if (userId) {
      this.filters.userId = userId;
    }
    const status = query.get('status');
    if (status && status in COMMENT_STATUS_LABELS) {
      this.filters.status = status as CommentStatus;
    }
    this.typed.pipe(debounceTime(300), takeUntilDestroyed(inject(DestroyRef))).subscribe(() => this.apply());
    this.load();
    this.loadSettings();
  }

  protected selectTab(value: string | number | undefined): void {
    const tab = value as Tab;
    this.tab.set(tab);
    if (tab === 'bans') {
      this.loadBans();
    } else if (tab === 'words') {
      this.loadWords();
    } else if (tab === 'settings') {
      this.loadSettings();
    }
  }

  // --- File de moderation ------------------------------------------------------

  protected get filtered(): boolean {
    return !!this.filters.q?.trim() || !!this.filters.status || !!this.filters.type || !!this.filters.targetId
      || !!this.filters.userId || !!this.filters.reported;
  }

  protected onInput(): void {
    this.typed.next();
  }

  protected apply(): void {
    this.first = 0;
    this.load();
  }

  protected reset(): void {
    this.filters = { status: null, type: null, targetId: null, userId: null, q: '', reported: false };
    this.apply();
  }

  protected onPage(event: TableLazyLoadEvent): void {
    this.first = event.first ?? 0;
    this.pageSize = event.rows ?? this.pageSize;
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.api.comments(Math.floor(this.first / this.pageSize), this.pageSize, this.filters).subscribe({
      next: (page) => {
        this.rows.set(page.content);
        this.total.set(page.totalElements);
        this.loading.set(false);
        this.error.set(null);
      },
      error: (error) => {
        this.loading.set(false);
        this.error.set(errorMessage(error));
      },
    });
  }

  protected typeLabel(type: CommunityType): string {
    return COMMUNITY_TYPE_LABELS[type];
  }

  protected statusLabel(status: CommentStatus): (typeof COMMENT_STATUS_LABELS)[CommentStatus] {
    return COMMENT_STATUS_LABELS[status];
  }

  protected filterByTarget(comment: AdminComment): void {
    this.filters = { ...this.filters, type: comment.targetType, targetId: comment.targetId };
    this.apply();
  }

  protected filterByAuthor(comment: AdminComment): void {
    this.filters = { ...this.filters, userId: comment.userId };
    this.apply();
  }

  protected targetLink(comment: AdminComment): string[] | null {
    return comment.targetType === 'QUIZ' ? ['/admin/quiz', String(comment.targetId)]
      : this.isAdmin() ? ['/admin/actualites'] : null;
  }

  protected openHide(comment: AdminComment): void {
    this.hideNote = '';
    this.hideTarget.set(comment);
  }

  protected confirmHide(): void {
    const comment = this.hideTarget();
    if (!comment) {
      return;
    }
    this.run(this.api.hide(comment.id, this.hideNote.trim() || null), 'Commentaire masque',
      () => this.hideTarget.set(null));
  }

  protected show(comment: AdminComment): void {
    this.run(this.api.show(comment.id), comment.status === 'PENDING' ? 'Commentaire valide' : 'Commentaire reaffiche');
  }

  protected togglePin(comment: AdminComment): void {
    this.run(this.api.pin(comment.id, !comment.pinned), comment.pinned ? 'Commentaire desepingle' : 'Commentaire epingle');
  }

  protected remove(comment: AdminComment): void {
    this.confirmation.confirm({
      header: 'Supprimer le commentaire',
      message: 'Il disparait pour les joueurs, ses reponses avec lui. Il reste dans cette liste (etat Supprime).',
      acceptLabel: 'Supprimer',
      rejectLabel: 'Garder',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', outlined: true },
      accept: () => this.run(this.api.delete(comment.id), 'Commentaire supprime'),
    });
  }

  protected openReply(comment: AdminComment): void {
    this.replyBody = '';
    this.replyTarget.set(comment);
  }

  protected confirmReply(): void {
    const comment = this.replyTarget();
    if (!comment || !this.replyBody.trim()) {
      return;
    }
    const parentId = comment.parentId ?? comment.id;
    this.run(this.api.postOfficial(comment.targetType, comment.targetId, this.replyBody.trim(), parentId, false),
      'Reponse RAF publiee', () => this.replyTarget.set(null));
  }

  protected openBan(userId: number, name: string | null): void {
    this.banDays = 3;
    this.banReason = '';
    this.banTarget.set({ userId, name });
  }

  protected confirmBan(): void {
    const target = this.banTarget();
    if (!target) {
      return;
    }
    this.run(this.api.ban(target.userId, this.banDays, this.banReason.trim() || null), 'Joueur interdit de commenter',
      () => {
        this.banTarget.set(null);
        this.loadBans();
      });
  }

  protected unban(ban: CommunityBan): void {
    this.run(this.api.unban(ban.userId), 'Interdiction levee', () => this.loadBans());
  }

  private run(call: ReturnType<CommunityApi['delete']>, summary: string, after?: () => void): void {
    this.busy.set(true);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        this.messages.add({ severity: 'success', summary });
        after?.();
        this.load();
      },
      error: (error) => {
        this.busy.set(false);
        this.messages.add({ severity: 'error', summary: 'Operation impossible', detail: errorMessage(error) });
      },
    });
  }

  // --- Signalements ------------------------------------------------------------

  protected openReports(comment: AdminComment): void {
    this.reports.set([]);
    this.reportsTarget.set(comment);
    this.api.reports(comment.id).subscribe({
      next: (reports) => this.reports.set(reports),
      error: (error) => this.messages.add({ severity: 'error', summary: 'Chargement impossible', detail: errorMessage(error) }),
    });
  }

  protected dismissReports(comment: AdminComment): void {
    this.run(this.api.dismissReports(comment.id), 'Signalements clos', () => this.reportsTarget.set(null));
  }

  // --- Mots interdits ----------------------------------------------------------

  private loadWords(): void {
    this.api.bannedWords().subscribe({
      next: (words) => this.words.set(words),
      error: (error) => this.messages.add({ severity: 'error', summary: 'Chargement impossible', detail: errorMessage(error) }),
    });
  }

  protected addWord(): void {
    const word = this.newWord.trim();
    if (word && !this.busy()) {
      this.run(this.api.addBannedWord(word), 'Mot ajoute', () => {
        this.newWord = '';
        this.loadWords();
      });
    }
  }

  protected removeWord(word: BannedWord): void {
    this.run(this.api.removeBannedWord(word.id), 'Mot retire', () => this.loadWords());
  }

  // --- Interdictions -----------------------------------------------------------

  private loadBans(): void {
    this.api.bans().subscribe({
      next: (bans) => this.bans.set(bans),
      error: (error) => this.messages.add({ severity: 'error', summary: 'Chargement impossible', detail: errorMessage(error) }),
    });
  }

  // --- Reglages ----------------------------------------------------------------

  private loadSettings(): void {
    this.api.settings().subscribe({
      next: (settings) => {
        this.settings.set(settings);
        this.draft = structuredClone(settings);
      },
      error: (error) => this.messages.add({ severity: 'error', summary: 'Chargement impossible', detail: errorMessage(error) }),
    });
  }

  protected settingsDirty(): boolean {
    return !!this.draft && JSON.stringify(this.draft) !== JSON.stringify(this.settings());
  }

  protected saveSettings(): void {
    if (!this.draft) {
      return;
    }
    this.busy.set(true);
    this.api.updateSettings(this.draft).subscribe({
      next: (settings) => {
        this.busy.set(false);
        this.settings.set(settings);
        this.draft = structuredClone(settings);
        this.messages.add({ severity: 'success', summary: 'Reglages enregistres', detail: 'Ils valent tout de suite dans l\'app.' });
      },
      error: (error) => {
        this.busy.set(false);
        this.messages.add({ severity: 'error', summary: 'Enregistrement impossible', detail: errorMessage(error) });
      },
    });
  }
}
