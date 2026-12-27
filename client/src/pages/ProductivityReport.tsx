import { Capacitor } from "@capacitor/core";
import { useState, useMemo } from "react";
import { buildTaskReport } from "@shared/taskReport";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { buildReportTimeline, type ReportPeriod } from "@shared/taskTimeline";
import { filterReportTasks } from "@shared/reportPeriod";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileDown,
  CheckCircle2,
  Circle,
  Calendar,
  User,
  Trash2,
  ChevronDown,
  X,
  TrendingUp,
  Target,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, LineChart, Line, Area, AreaChart } from "recharts";

interface Task {
  id: number;
  messageId: number;
  chatRoomId: number;
  creatorId: number;
  assignedToId: number | null;
  assignedToName: string | null;
  taskNumber: number;
  description: string;
  dueDate: Date | null;
  priority: string;
  status: "pending" | "completed";
  createdAt: Date;
  completedAt?: Date | null;
  updatedAt: Date;
}

interface ParticipantMetrics {
  name: string;
  total: number;
  pending: number;
  completed: number;
  completionRate: number;
}

export default function ProductivityReport() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [selectedRoom, setSelectedRoom] = useState<number | undefined>();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedResponsibles, setSelectedResponsibles] = useState<string[]>([]);
  const [showResponsibleFilter, setShowResponsibleFilter] = useState(false);
  const [selectedChartResponsibles, setSelectedChartResponsibles] = useState<string[]>([]);
  const [showChartResponsibleFilter, setShowChartResponsibleFilter] = useState(false);
  const [period, setPeriod] = useState<ReportPeriod>("month");

  // Queries
  const roomsQuery = trpc.chat.rooms.useQuery(undefined, { enabled: !!user });
  const tasksQuery = trpc.tasks.list.useQuery(
    { chatRoomId: selectedRoom || 0 },
    { enabled: !!selectedRoom && !!user }
  );

  const [generating, setGenerating] = useState(false);
  const room = roomsQuery.data?.find(room => room.id === selectedRoom);

  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfKeys, setPdfKeys] = useState<string[] | undefined>();
  const pdfPeople = useMemo(
    () => pdfOpen ? buildTaskReport(tasksQuery.data ?? []).people : [],
    [pdfOpen, tasksQuery.data]
  );
  const validSelection = !pdfKeys || (pdfKeys.length > 0 &&
    pdfKeys.every(key => pdfPeople.some(person => person.key === key)));

  async function exportPdf() {
    if (!room || generating || !validSelection) return;
    setGenerating(true);
    try {
      const [{ downloadTaskReport }, result] = await Promise.all([
        import("@/lib/taskReportPdf"),
        tasksQuery.refetch({ throwOnError: true }),
      ]);
      if (!result.data) throw new Error("Sem dados da sala");
      await downloadTaskReport(result.data, room.name, pdfKeys);
      setPdfOpen(false);
    } catch {
      toast.error("Não foi possível gerar o PDF. Confira a seleção e a conexão e tente novamente.");
    } finally {
      setGenerating(false);
    }
  }

  const tasks = useMemo(() => {
    if (!tasksQuery.data) return [];
    return tasksQuery.data as unknown as Task[];
  }, [tasksQuery.data]);

  const reportLists = useMemo(() => filterReportTasks(tasks, period), [tasks, period]);
  const reportCreatedTasks = reportLists.created as Task[];
  const reportCompletedTasks = reportLists.completed as Task[];

  const matchesReportFilters = (task: Task) => {
    const matchesSearch = task.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (task.assignedToName?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false);
    const matchesResponsible = selectedResponsibles.length === 0 ||
      (task.assignedToName && selectedResponsibles.includes(task.assignedToName));
    return matchesSearch && matchesResponsible;
  };

  const filteredCreatedTasks = useMemo(
    () => reportCreatedTasks.filter(matchesReportFilters),
    [reportCreatedTasks, searchQuery, selectedResponsibles],
  );
  const filteredCompletedTasks = useMemo(
    () => reportCompletedTasks.filter(matchesReportFilters),
    [reportCompletedTasks, searchQuery, selectedResponsibles],
  );
  const reportVisibleTasks = useMemo(
    () => [...filteredCreatedTasks, ...filteredCompletedTasks.filter((task) => !filteredCreatedTasks.some((created) => created.id === task.id))],
    [filteredCreatedTasks, filteredCompletedTasks],
  );

  const allResponsibles = useMemo(() => {
    const responsibles = new Set<string>();
    reportVisibleTasks.forEach((task) => {
      if (task.assignedToName) responsibles.add(task.assignedToName);
    });
    return Array.from(responsibles).sort();
  }, [reportVisibleTasks]);

  const timelineData = useMemo(() => {
    const chartTasks = selectedChartResponsibles.length === 0
      ? tasks
      : tasks.filter(task => task.assignedToName && selectedChartResponsibles.includes(task.assignedToName));
    return buildReportTimeline(chartTasks, period);
  }, [tasks, period, selectedChartResponsibles]);

  const createdTasks = filteredCreatedTasks;
  const pendingTasks = filteredCreatedTasks.filter((task) => task.status === "pending");
  const completedTasks = filteredCompletedTasks;

  const participantMetrics = useMemo(() => {
    const metrics: Record<string, ParticipantMetrics> = {};

    reportVisibleTasks.forEach((task) => {
      const responsible = task.assignedToName || "Sem responsável";
      if (!metrics[responsible]) {
        metrics[responsible] = {
          name: responsible,
          total: 0,
          pending: 0,
          completed: 0,
          completionRate: 0,
        };
      }

      metrics[responsible].total++;
      if (task.status === "pending") {
        metrics[responsible].pending++;
      } else {
        metrics[responsible].completed++;
      }
    });

    // Calculate completion rates
    Object.values(metrics).forEach((m) => {
      m.completionRate = m.total > 0 ? Math.round((m.completed / m.total) * 100) : 0;
    });

    return Object.values(metrics).sort((a, b) => b.total - a.total);
  }, [reportVisibleTasks]);

  const chartData = useMemo(() => {
    return participantMetrics.map((metric) => ({
      name: metric.name,
      pending: metric.pending,
      completed: metric.completed,
    }));
  }, [participantMetrics]);

  const toggleResponsible = (name: string) => {
    setSelectedResponsibles((prev) =>
      prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name]
    );
  };

  const deleteTaskMutation = trpc.tasks.deleteTask.useMutation();

  const deleteTask = async (taskId: number) => {
    try {
      await deleteTaskMutation.mutateAsync({ taskId });
      tasksQuery.refetch();
    } catch (error) {
      console.error("Error deleting task:", error);
    }
  };

  const formatDate = (date: Date | null | undefined) => {
    if (!date) return "-";
    return new Date(date).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "high":
        return "bg-red-100 text-red-800 border-red-300";
      case "medium":
        return "bg-yellow-100 text-yellow-800 border-yellow-300";
      default:
        return "bg-green-100 text-green-800 border-green-300";
    }
  };

  const getPriorityLabel = (priority: string) => {
    switch (priority) {
      case "high":
        return "Alta";
      case "medium":
        return "Média";
      default:
        return "Baixa";
    }
  };

  if (!user) {
    return <div className="p-8">Carregando...</div>;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <ScrollArea className="h-screen">
        <div className="p-4 md:p-8" style={Capacitor.getPlatform() === "ios" ? {paddingTop:"calc(1rem + env(safe-area-inset-top))", paddingBottom:"calc(1rem + env(safe-area-inset-bottom))"} : undefined}>
          <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setLocation("/chat")}
              className="border-teal-200 text-teal-700 hover:bg-teal-50"
            >
              ← Voltar
            </Button>
            <h1 className="text-3xl md:text-4xl font-bold text-slate-900">
              Relatório de Atividades
            </h1>
          </div>
          <p className="text-slate-600 ml-12">Acompanhe o desempenho das tarefas por participante</p>
        </div>

        {/* Shared filters: one period controls cards, lists and both chart series. */}
        <div className="mb-8 flex flex-wrap gap-4">
          <Select disabled={generating} value={selectedRoom?.toString()} onValueChange={(v) => setSelectedRoom(parseInt(v))}>
            <SelectTrigger className="w-full md:w-64 bg-white border-slate-200 border-2">
              <SelectValue placeholder="Selecione uma sala" />
            </SelectTrigger>
            <SelectContent>
              {roomsQuery.data?.map((room: any) => (
                <SelectItem key={room.id} value={room.id.toString()}>
                  {room.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={period} onValueChange={(value) => setPeriod(value as ReportPeriod)}>
            <SelectTrigger className="w-full md:w-56 bg-white border-slate-200 border-2">
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="week">Últimos 7 dias</SelectItem>
              <SelectItem value="month">Últimos 30 dias</SelectItem>
              <SelectItem value="quarter">Últimos 90 dias</SelectItem>
              <SelectItem value="all">Todo o período</SelectItem>
            </SelectContent>
          </Select>
          <Button
            disabled={!room || generating || !tasksQuery.data}
            onClick={() => { setPdfKeys(undefined); setPdfOpen(true); }}
            className="h-10 w-full bg-teal-700 text-white hover:bg-teal-800 md:ml-auto md:w-auto"
            aria-describedby="pdf-scope"
          >
            <FileDown /> {generating ? "Gerando PDF…" : "Gerar relatório em PDF"}
          </Button>
          <Dialog open={pdfOpen} onOpenChange={open => { if (!generating) setPdfOpen(open); }}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Relatório em PDF</DialogTitle>
                <DialogDescription>
                  {room?.name} · Criações e conclusões dos últimos 30 dias e todas as pendências.
                </DialogDescription>
              </DialogHeader>
              <fieldset disabled={generating} className="min-w-0">
                <legend className="mb-2 font-medium">Responsáveis</legend>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg bg-teal-50 p-3 font-medium text-teal-900">
                  <input type="checkbox" className="size-4 accent-teal-700" checked={!pdfKeys}
                    onChange={e => setPdfKeys(e.target.checked ? undefined : [])} />
                  Todos da sala
                </label>
                <div className="max-h-[35dvh] overflow-y-auto divide-y">
                  {pdfPeople.map(person => (
                    <label key={person.key} className="flex cursor-pointer items-center gap-3 p-3 hover:bg-slate-50">
                      <input type="checkbox" className="size-4 shrink-0 accent-teal-700"
                        checked={pdfKeys?.includes(person.key) ?? false}
                        onChange={e => setPdfKeys(e.target.checked
                          ? [...(pdfKeys ?? []), person.key]
                          : pdfKeys?.filter(key => key !== person.key))} />
                      <span className="break-words min-w-0">{person.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="text-sm text-slate-600" aria-live="polite">
                {!pdfKeys ? "Marque um nome para gerar um PDF individual."
                  : !validSelection ? "Selecione um responsável disponível ou todos da sala."
                  : pdfKeys.length === 1 ? "O PDF incluirá apenas as tarefas do responsável selecionado."
                  : `Um único PDF reunirá os ${pdfKeys.length} responsáveis selecionados.`}
              </p>
              <DialogFooter>
                <Button variant="outline" disabled={generating} onClick={() => setPdfOpen(false)}>Cancelar</Button>
                <Button className="bg-teal-700 hover:bg-teal-800" disabled={generating || !validSelection} onClick={exportPdf}>
                  <FileDown /> {generating ? "Gerando PDF…" : Capacitor.getPlatform() === "ios" ? "Salvar ou compartilhar PDF" : "Baixar PDF"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <p id="pdf-scope" className="w-full text-sm text-slate-600 md:text-right">
            {room ? "Escolha os responsáveis ao gerar o PDF. O período do PDF é de 30 dias e inclui todas as pendências." : "Selecione uma sala para gerar o PDF."}
          </p>
        </div>

        {selectedRoom && (
          <>
            {/* Overall Stats */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
              <Card className="bg-white border-slate-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Total de Tarefas</p>
                    <p className="text-3xl font-bold text-slate-900">{reportVisibleTasks.length}</p>
                  </div>
                  <div className="p-3 bg-slate-100 rounded-lg">
                    <Target className="w-6 h-6 text-slate-600" />
                  </div>
                </div>
              </Card>

              <Card className="bg-white border-slate-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Pendentes</p>
                    <p className="text-3xl font-bold text-orange-600">{pendingTasks.length}</p>
                  </div>
                  <div className="p-3 bg-orange-100 rounded-lg">
                    <Circle className="w-6 h-6 text-orange-600" />
                  </div>
                </div>
              </Card>

              <Card className="bg-white border-slate-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Concluídas</p>
                    <p className="text-3xl font-bold text-green-600">{completedTasks.length}</p>
                  </div>
                  <div className="p-3 bg-green-100 rounded-lg">
                    <CheckCircle2 className="w-6 h-6 text-green-600" />
                  </div>
                </div>
              </Card>

              <Card className="bg-white border-slate-200 p-6 hover:shadow-lg transition-shadow">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Taxa de Conclusão</p>
                    <p className="text-3xl font-bold text-teal-600">
                      {reportVisibleTasks.length > 0 ? Math.round((completedTasks.length / reportVisibleTasks.length) * 100) : 0}%
                    </p>
                  </div>
                  <div className="p-3 bg-teal-100 rounded-lg">
                    <TrendingUp className="w-6 h-6 text-teal-600" />
                  </div>
                </div>
              </Card>
            </div>

            {/* Participant Indicators */}
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-slate-900 mb-6">Indicadores por Participante</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {participantMetrics.map((metric) => (
                  <Card key={metric.name} className="bg-white border-slate-200 hover:shadow-lg transition-shadow">
                    <div className="p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="font-semibold text-slate-900 truncate text-sm">{metric.name}</h3>
                        <div className="text-2xl font-bold text-teal-600">{metric.completionRate}%</div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-slate-600">Total</span>
                          <span className="font-semibold text-slate-900">{metric.total}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-slate-600">Pendentes</span>
                          <span className="font-semibold text-orange-600">{metric.pending}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-slate-600">Concluídas</span>
                          <span className="font-semibold text-green-600">{metric.completed}</span>
                        </div>
                      </div>

                      {/* Mini Bar Chart */}
                      <div className="mt-4 h-16 flex items-end justify-center gap-2">
                        <div className="flex flex-col items-center gap-1">
                          <div
                            className="w-4 bg-orange-500 rounded-t"
                            style={{ height: `${Math.max((metric.pending / Math.max(metric.total, 1)) * 100, 8)}%` }}
                          />
                          <span className="text-xs text-slate-600">P</span>
                        </div>
                        <div className="flex flex-col items-center gap-1">
                          <div
                            className="w-4 bg-green-500 rounded-t"
                            style={{ height: `${Math.max((metric.completed / Math.max(metric.total, 1)) * 100, 8)}%` }}
                          />
                          <span className="text-xs text-slate-600">C</span>
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div className="mt-4 w-full bg-slate-200 rounded-full h-2">
                        <div
                          className="bg-teal-600 h-2 rounded-full transition-all"
                          style={{ width: `${metric.completionRate}%` }}
                        />
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>

            {/* Bar Chart by Responsible */}
            <div className="mt-8 bg-white rounded-lg border border-slate-200 shadow-sm p-6">
              <h2 className="text-2xl font-bold text-slate-900 mb-6">Tarefas por Responsável</h2>
              <div className="w-full h-96">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} />
                    <YAxis />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }}
                      formatter={(value) => value}
                    />
                    <Legend />
                    <Bar dataKey="pending" fill="#f97316" name="Pendentes" />
                    <Bar dataKey="completed" fill="#22c55e" name="Concluídas" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Timeline Chart */}
            <div className="mt-8 bg-white rounded-lg border border-slate-200 shadow-sm p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold text-slate-900">Evolução de Tarefas</h2>
                <div className="relative">
                  <Button
                    variant="outline"
                    className="justify-between bg-slate-50 border-slate-200"
                    onClick={() => setShowChartResponsibleFilter(!showChartResponsibleFilter)}
                  >
                    <span>
                      {selectedChartResponsibles.length === 0
                        ? "Filtrar por responsável"
                        : `${selectedChartResponsibles.length} selecionado(s)`}
                    </span>
                    <ChevronDown className="w-4 h-4 ml-2" />
                  </Button>
                  {showChartResponsibleFilter && (
                    <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-lg shadow-lg z-10">
                      <div className="p-4 max-h-64 overflow-y-auto">
                        {allResponsibles.map((responsible) => (
                          <label key={responsible} className="flex items-center gap-2 mb-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedChartResponsibles.includes(responsible)}
                              onChange={() => {
                                setSelectedChartResponsibles((prev) =>
                                  prev.includes(responsible)
                                    ? prev.filter((r) => r !== responsible)
                                    : [...prev, responsible]
                                );
                              }}
                              className="rounded border-slate-300"
                            />
                            <span className="text-sm text-slate-700">{responsible}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {selectedChartResponsibles.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {selectedChartResponsibles.map((responsible) => (
                    <Badge key={responsible} variant="secondary" className="bg-slate-100 text-slate-800">
                      {responsible}
                      <X
                        className="w-3 h-3 ml-1 cursor-pointer"
                        onClick={() =>
                          setSelectedChartResponsibles((prev) => prev.filter((r) => r !== responsible))
                        }
                      />
                    </Badge>
                  ))}
                </div>
              )}
              <div className="w-full h-96">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={timelineData}>
                    <defs>
                      <linearGradient id="colorCreated" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.8}/>
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorCompleted" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#22c55e" stopOpacity={0.8}/>
                        <stop offset="95%" stopColor="#22c55e" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" />
                    <YAxis />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }}
                    />
                    <Legend />
                    <Area type="monotone" dataKey="created" stroke="#3b82f6" fillOpacity={1} fill="url(#colorCreated)" name="Criadas" />
                    <Area type="monotone" dataKey="completed" stroke="#22c55e" fillOpacity={1} fill="url(#colorCompleted)" name="Concluídas" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Task List Section */}
            <div className="bg-white rounded-lg border border-slate-200 shadow-sm">
              <div className="p-6 border-b border-slate-200">
                <h2 className="text-2xl font-bold text-slate-900 mb-6">Lista de Tarefas</h2>

                {/* Filters */}
                <div className="flex flex-col gap-4">
                  <Input
                    placeholder="Buscar por descrição ou responsável..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="bg-slate-50 border-slate-200"
                  />

                  {/* Responsible Filter */}
                  <div className="relative">
                    <Button
                      variant="outline"
                      className="w-full justify-between bg-slate-50 border-slate-200"
                      onClick={() => setShowResponsibleFilter(!showResponsibleFilter)}
                    >
                      <span>
                        {selectedResponsibles.length === 0
                          ? "Filtrar por responsável"
                          : `${selectedResponsibles.length} selecionado(s)`}
                      </span>
                      <ChevronDown className="w-4 h-4" />
                    </Button>

                    {showResponsibleFilter && (
                      <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-slate-200 rounded-lg shadow-lg z-10 p-4">
                        <div className="space-y-2 max-h-48 overflow-y-auto">
                          {allResponsibles.map((responsible) => (
                            <label key={responsible} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedResponsibles.includes(responsible)}
                                onChange={() => toggleResponsible(responsible)}
                                className="rounded border-slate-300"
                              />
                              <span className="text-sm text-slate-700">{responsible}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Selected badges */}
                    {selectedResponsibles.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {selectedResponsibles.map((responsible) => (
                          <Badge key={responsible} variant="secondary" className="bg-teal-100 text-teal-800">
                            {responsible}
                            <button
                              onClick={() => toggleResponsible(responsible)}
                              className="ml-1 hover:text-teal-900"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabs for Pending and Completed */}
              <Tabs defaultValue="pending" className="w-full">
                <TabsList className="w-full justify-start rounded-none border-b border-slate-200 bg-slate-50 p-0">
                  <TabsTrigger
                    value="pending"
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-teal-600 data-[state=active]:bg-white"
                  >
                    <Calendar className="w-4 h-4 mr-2 text-teal-600" />
                    Criadas ({createdTasks.length})
                  </TabsTrigger>
                  <TabsTrigger
                    value="completed"
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-teal-600 data-[state=active]:bg-white"
                  >
                    <CheckCircle2 className="w-4 h-4 mr-2 text-green-600" />
                    Concluídas ({completedTasks.length})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="pending" className="p-6">
                  {createdTasks.length === 0 ? (
                    <div className="text-center py-12">
                      <Calendar className="w-12 h-12 text-slate-400 mx-auto mb-4" />
                      <p className="text-slate-600">Nenhuma tarefa criada no período.</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {createdTasks.map((task) => (
                        <Card key={task.id} className="border-slate-200 hover:shadow-md transition-shadow">
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-2">
                                  <span className="font-semibold text-slate-900">Tarefa #{task.taskNumber || task.id}</span>
                                  <Badge variant="outline" className={getPriorityColor(task.priority)}>
                                    {getPriorityLabel(task.priority)}
                                  </Badge>
                                </div>
                                <p className="text-slate-700 mb-3">{task.description}</p>
                                <div className="flex items-center gap-4 text-sm text-slate-600">
                                  {task.assignedToName && (
                                    <div className="flex items-center gap-1">
                                      <User className="w-4 h-4" />
                                      <span>{task.assignedToName}</span>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-1">
                                    <Calendar className="w-4 h-4" />
                                    <span>Criada em: {formatDate(task.createdAt)}</span>
                                  </div>
                                </div>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => deleteTask(task.id)}
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="completed" className="p-6">
                  {completedTasks.length === 0 ? (
                    <div className="text-center py-12">
                      <Circle className="w-12 h-12 text-slate-400 mx-auto mb-4" />
                      <p className="text-slate-600">Nenhuma tarefa concluída ainda</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {completedTasks.map((task) => (
                        <Card key={task.id} className="border-slate-200 bg-slate-50 hover:shadow-md transition-shadow">
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-2">
                                  <span className="font-semibold text-slate-900">Tarefa #{task.id}</span>
                                  <Badge variant="outline" className={getPriorityColor(task.priority)}>
                                    {getPriorityLabel(task.priority)}
                                  </Badge>
                                </div>
                                <p className="text-slate-700 mb-3 line-through text-slate-500">
                                  {task.description}
                                </p>
                                <div className="flex flex-col gap-3 text-sm text-slate-600">
                                  {task.assignedToName && (
                                    <div className="flex items-center gap-1">
                                      <User className="w-4 h-4" />
                                      <span>{task.assignedToName}</span>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-1">
                                    <Calendar className="w-4 h-4" />
                                    <span>Criada em: {formatDate(task.createdAt)}</span>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <Calendar className="w-4 h-4" />
                                    <span>Concluída em: {formatDate(task.completedAt)}</span>
                                  </div>
                                </div>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => deleteTask(task.id)}
                                className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          </div>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
          </>
        )}
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
