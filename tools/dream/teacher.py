"""Учитель Читателя: локальная Qwen4 смотрит на сообщение и выбирает подходящие картины и силу движения.

Ответ модели не пишется словами: берём вероятности всех вариантов сразу после вопроса, это одно чтение на сообщение.
Запуск модели берём из tools/qwen/engine.py, там же описано, какие нужны файлы.
"""
import ctypes as C
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / 'qwen'))
import numpy as np  # noqa: E402
from engine import B, F32, I32, LLAMA_DIR, MODEL, Batch, BuftOverride, Engine, P  # noqa: E402

# Как выглядит сон каждой картины и какое у него настроение
LOOKS = {
    'Ван Гог: тополя': 'осень, голубое небо и охристые кроны, ветер, беспокойство',
    'Ван Гог: автопортрет': 'синее с золотом, взгляд внутрь себя, одиночество, напряжение',
    'Ван Гог: поле': 'сочная зелень под светлым небом, трава, весна, свежесть, простор',
    'Уистлер: ноктюрн': 'ночь, искры и огни в темноте, тайна, салют, тишина',
    'Моне: мостик': 'зелёный пруд, лето, покой, тень, вода и сад',
    'Моне: закат': 'синее море и розовый закат, прощание, вечер, нежность',
    'Моне: сад': 'пёстрые цветы, праздник лета, радость, пестрота',
    'Моне: Венеция': 'бирюзовая вода в дымке, прохлада, мечта, даль',
    'Тёрнер: пожар': 'огонь, дым, катастрофа, жар, страсть, гнев',
    'Тёрнер: Венеция': 'золотистый туман, воспоминание, путешествие, тепло',
    'Хокусай: красная Фудзи': 'рыжая гора и облака, величие, спокойная сила, рассвет',
    'Хокусай: гроза': 'чёрное и красное, молния, угроза, страх, злость',
    'Климт: колыбель': 'пёстрые ткани, младенец, сон, уют, забота, семья',
    'Климт: Мэда': 'светлое и розовое, девочка, нежность, каприз, детство',
    'Сёра: море': 'светлые точки, пляж, полдень, тишина, прозрачность',
    'Редон: Руссель': 'оранжевое и голубое сияние, задумчивость, цветы, видение',
    'Гоген: у моря': 'фиолетовое и розовое, тропики, страсть, экзотика, загадка',
    'Гоген: стога': 'красные стога и поле, деревня, труд, урожай, земля',
    'Руссо: джунгли': 'густые тропические листья, дикая природа, звери, приключение',
    'Кросс: облако': 'розовое облако из точек, восторг, счастье, влюблённость, мечты',
    'Кросс: скалы': 'рыжие скалы и голубое море, солнце, отпуск, камень',
    'Марк: ласки': 'мягкие яркие изгибы, зверьки, игра, сказка, доброта',
    'Прендергаст: бухта': 'толпа гуляющих, шум, дети, выходной, веселье',
    'Хассам: флаги': 'красно-синие флаги, город, победа, парад, гордость, толпа',
    'Синьяк: кипарисы': 'синие точки и паруса, прохладный вечер, грусть, порядок',
    'Тиффани: окно': 'медовый свет сквозь стекло, роскошь, вечернее солнце, благодарность',
    'Витраж': 'алое и синее стекло, храм, вера, торжество, древность',
    'Мозаика: козерог': 'песочные камешки, древность, пустыня, терпение, история',
    'Моррис: тюльпаны': 'зелёные завитки листьев, рост, утро, спокойный сад',
    'Моррис: фиалки': 'тёмно-синее с золотыми цветами, ночь, роскошь, тайный сад',
    'Моррис: павлины': 'терракота и зелень, птицы, старый дом, достоинство',
    'Шаль': 'малиновые цветы, бабушка, тепло, наряд, традиция',
    'Гобелен': 'тысяча цветов на тёмном, легенда, рыцари, средневековье, сказка',
    'Вышивка: журавль': 'красные облака и белая птица, удача, полёт, Восток, надежда',
    'Вышивка: кантха': 'светлый узор ниток, ремесло, терпение, пестрота, память',
    'Бархат: гвоздики': 'малиновый бархат, любовь, страсть, богатство, театр',
    'Лоскутное одеяло': 'разноцветные лоскуты, хаос, путаница, шутка, дом, разнообразие',
    'Саронг': 'синие цветы на светло-жёлтом, лёгкость, ясность, чистота, простота',
    'Изразцы': 'бирюза и синева, геометрия, порядок, математика, техника, холод',
    'Эмаль: лотос': 'красное, зелёное и золото, праздник, еда, пряности, энергия',
}
NAMES = list(LOOKS)
MARKS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmn'  # один вариант — одна буква и один токен
MOVES = '0123456789'


def dream_prompt(order):
    lines = '\n'.join(f'{MARKS[k]} — {LOOKS[NAMES[i]]}' for k, i in enumerate(order))
    return ('<|im_start|>system\nТы подбираешь сон к сообщению человека. Вот сорок снов:\n' + lines +
            '\nВыбери сон, который лучше всего передаёт смысл, образы и чувство сообщения. Ответь одной буквой.<|im_end|>\n<|im_start|>user\n')


MOVE_PROMPT = ('<|im_start|>system\nОцени, сколько движения и бури в сообщении человека, от 0 до 9. 0 — полная тишина, сон, покой. '
               '3 — спокойная беседа. 6 — веселье, спешка, волнение. 9 — ярость, катастрофа, бешеная скорость. Ответь одной цифрой.<|im_end|>\n<|im_start|>user\n')
TAIL = '<|im_end|>\n<|im_start|>assistant\n<think></think>'


class Teacher(Engine):
    """Та же модель, но без перехвата слоёв и сразу много сообщений: все продолжают одно общее начало."""

    def __init__(self, seqs=24, n_ctx=8192, threads=6):
        self.seqs = seqs
        self._parallel = (seqs, n_ctx)
        super().__init__(MODEL, n_ctx=n_ctx, threads=threads, gpu_layers=99, cpu_moe=99)  # эксперты в ОЗУ: иначе память под ряды не влезает в 8 ГБ и всё медленнее

    def _signatures(self):
        super()._signatures()
        L = self.ll
        for name, res, *args in (('llama_memory_seq_cp', None, P, I32, I32, I32, I32), ('llama_memory_seq_rm', B, P, I32, I32, I32)):
            fn = getattr(L, name)
            fn.restype, fn.argtypes = res, args
        # Engine создаёт контекст сам; подменяем настройки, чтобы не повторять весь запуск
        make, (seqs, ctx) = L.llama_init_from_model, self._parallel

        def init(model, cp):
            cp.n_seq_max, cp.kv_unified, cp.n_ctx, cp.n_batch, cp.n_ubatch = seqs + 1, True, ctx, 2048, 512
            cp.cb_eval = None
            return make(model, cp)
        self.ll = type('L', (), {'__getattr__': lambda _, k: init if k == 'llama_init_from_model' else getattr(L, k)})()

    def _init_lens(self, *a):
        pass

    def _init_dream(self, *a):
        pass

    def feed(self, items):
        """items: (токен, место, номер ряда, нужен ли ответ). Возвращает ответы по порядку."""
        n = len(items)
        tok, pos, count, flag = (I32 * n)(), (I32 * n)(), (I32 * n)(*[1] * n), (C.c_int8 * n)()
        rows, ids = (C.POINTER(I32) * n)(), (I32 * n)()
        for i, (t, p, s, want) in enumerate(items):
            tok[i], pos[i], ids[i], flag[i] = t, p, s, want
            rows[i] = C.cast(C.byref(ids, i * 4), C.POINTER(I32))
        ptr = lambda a: C.cast(a, P)
        code = self.ll.llama_decode(self.ctx, Batch(n, ptr(tok), None, ptr(pos), ptr(count), ptr(rows), ptr(flag)))
        if code:
            raise RuntimeError(f'llama_decode вернул {code}\n' + ''.join(self.log_lines[-5:]))
        return [np.ctypeslib.as_array(self.ll.llama_get_logits_ith(self.ctx, i), (self.n_vocab,)) for i, v in enumerate(items) if v[3]]

    def begin(self, text):
        self.reset()
        self.memory = self.ll.llama_get_memory(self.ctx)
        head = self.tokenize(text)
        for i in range(0, len(head), 1024):
            self.feed([(t, i + k, 0, i + k == len(head) - 1) for k, t in enumerate(head[i:i + 1024])])
        self.start = len(head)

    def choose(self, texts, answers):
        """Логарифмы вероятностей вариантов answers для каждого сообщения."""
        marks = [self.tokenize(a) for a in answers]
        assert all(len(m) == 1 for m in marks), 'Вариант должен быть одним токеном'
        marks, tail, out = [m[0] for m in marks], self.tokenize(TAIL), []
        for at in range(0, len(texts), self.seqs):
            items = []
            for s, text in enumerate(texts[at:at + self.seqs], 1):
                self.ll.llama_memory_seq_cp(self.memory, 0, s, -1, -1)
                line = self.tokenize(text)[:60] + tail
                items += [(t, self.start + k, s, k == len(line) - 1) for k, t in enumerate(line)]
            for v in self.feed(items):
                v = v[marks].astype(np.float64)
                out.append(v - np.logaddexp.reduce(v))
            for s in range(1, self.seqs + 1):
                self.ll.llama_memory_seq_rm(self.memory, s, -1, -1)
        return np.array(out)


if __name__ == '__main__':
    began = time.time()
    t = Teacher()
    print(f'загрузка {time.time() - began:.0f} с')
    began = time.time()
    t.begin(dream_prompt(range(40)))
    print(f'начало: {t.start} токенов, {time.time() - began:.1f} с')
    texts = ['я тебя люблю', 'мне страшно, за окном гроза', 'купил хлеба и молока', 'дедлайн завтра, ничего не готово!!!', 'бабушка связала шарф', 'спокойной ночи',
             'мы выиграли чемпионат', 'теорема Пифагора', 'кот уснул на клавиатуре', 'хочу на море', 'он умер вчера', 'привет', 'happy birthday!', 'ненавижу понедельники',
             'туман над рекой', 'запустили ракету на Марс', 'пахнет корицей и мандаринами', 'пожар', 'джунгли', 'мне одиноко', 'ребёнок сделал первый шаг', 'церковь на холме', 'сломался компьютер', 'ура, каникулы!'] * 2
    began = time.time()
    p = t.choose(texts, MARKS)
    print(f'{len(texts)} сообщений за {time.time() - began:.1f} с')
    for text, row in zip(texts[:24], p):
        print(f'{text:40}', ' | '.join(f'{NAMES[i]} {np.exp(row[i]):.2f}' for i in row.argsort()[::-1][:3]))
    print('повтор совпал:', float(np.abs(np.exp(p[:24]) - np.exp(p[24:])).max()))
