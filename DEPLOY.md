# Развёртывание в Oracle Cloud (OCI) через Docker

Схема: виртуальная машина в Oracle Cloud (IaaS) → Docker Compose → два контейнера:
`app` (Express + собранный React) и `caddy` (HTTPS на 80/443, сертификат Let's Encrypt выпускается сам).
База данных остаётся в Supabase, поэтому на сервере Postgres не нужен.

```
Браузер ──HTTPS──▶ Caddy (443) ──▶ app:3000 (Express) ──▶ Supabase (PostgreSQL)
                                                     └──▶ Gemini API, Gmail SMTP
```

## 1. Аккаунт и виртуальная машина
1. Зарегистрируйтесь на https://www.oracle.com/cloud/free/ . Для проверки просят банковскую карту; тарифы Always Free
   бесплатны, но выбирайте только ресурсы с пометкой «Always Free eligible». Домашний регион выбирается
   один раз и не меняется.
2. В консоли: **Compute → Instances → Create instance**.
   - **Image:** Canonical Ubuntu 22.04 или 24.04.
   - **Shape:** `VM.Standard.A1.Flex` (ARM Ampere, бесплатно до 4 OCPU / 24 GB), для проекта хватит 2 OCPU и 12 GB.
     Если пишет «Out of capacity», попробуйте другой Availability domain или повторите позже. Запасной вариант:
     `VM.Standard.E2.1.Micro` (x86, 1 GB RAM, сборка образа будет медленной, при нехватке памяти добавьте swap).
   - **Networking:** оставьте «Assign a public IPv4 address».
   - **SSH keys:** «Generate a key pair» и скачайте **приватный ключ** (`.key`). Потерянный ключ не восстановить.
3. После создания скопируйте **Public IP address** на странице инстанса.

## 2. Открыть порты 80 и 443 (в двух местах)
**Сеть Oracle.** Instance → Subnet → Security List → *Add Ingress Rules*:
Source CIDR `0.0.0.0/0`, IP Protocol TCP, Destination Port `80`; второе правило такое же для порта `443`.

**Файрвол самой Ubuntu.** В образах Oracle он закрывает всё, кроме SSH. Подключитесь и откройте порты:
```bash
ssh -i путь/к/ключу.key ubuntu@<PUBLIC_IP>
sudo iptables -L INPUT -n --line-numbers          # найдите номер правила REJECT (обычно последнее)
sudo iptables -I INPUT <номер_REJECT> -p tcp --dport 80  -j ACCEPT
sudo iptables -I INPUT <номер_REJECT> -p tcp --dport 443 -j ACCEPT
sudo apt-get install -y iptables-persistent && sudo netfilter-persistent save
```
(Правила должны стоять **выше** REJECT, иначе они не сработают.)

## 3. Установить Docker
```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
exit            # зайдите по SSH заново, чтобы группа применилась
docker --version && docker compose version
```

## 4. Получить код на сервер
Вариант А (через GitHub, если код запушен в репозиторий):
```bash
git clone https://github.com/Akbermet00/hhh.git wardrobe && cd wardrobe
```
Вариант Б (без GitHub), с вашего компьютера, из папки проекта:
```bash
scp -i путь/к/ключу.key -r Dockerfile .dockerignore docker-compose.yml Caddyfile .env.example package.json package-lock.json server.js src db client ubuntu@<PUBLIC_IP>:~/wardrobe/
```
(перед отправкой удалите локальные `client/node_modules` и `client/dist`, либо архивируйте проект без них).

## 5. Настроить `.env` на сервере
```bash
cd ~/wardrobe && cp .env.example .env && nano .env
```
Заполните (значения подставьте свои, файл `.env` никуда не коммитится):
```
NODE_ENV=production
SITE_ADDRESS=<IP через дефисы>.sslip.io       # например 129-151-10-20.sslip.io, либо свой домен
APP_URL=https://<тот же адрес>                # ссылка в письме подтверждения
DATABASE_URL=...                              # строка подключения Supabase (Session pooler)
DATABASE_SSL=true
JWT_SECRET=<вывод команды: openssl rand -hex 32>
GEMINI_API_KEY=...
GMAIL_USER=...                                # для писем подтверждения
GMAIL_APP_PASSWORD=...
```
**Домен не обязателен:** `sslip.io` превращает IP в имя (`129-151-10-20.sslip.io` указывает на `129.151.10.20`),
и Caddy выпустит для него настоящий сертификат. Если есть свой домен, создайте A-запись на IP и впишите домен.

> `JWT_SECRET` после запуска менять нельзя: от него зависит шифрование секретов 2FA, смена выйдет всем из аккаунта
> и сломает вход тем, кто включил 2FA.

## 6. Запуск
```bash
docker compose up -d --build
docker compose ps                  # app должен быть healthy, caddy running
docker compose logs -f app         # «Гардероб: http://localhost:3000»; Ctrl+C для выхода
```
Откройте `https://<SITE_ADDRESS>`. Первый запуск создаёт таблицы в Supabase автоматически.
Если вход в приложение работает, а письмо не приходит, проверьте `GMAIL_*` и `docker compose logs app`.

## 7. Обновление после изменений в коде
```bash
cd ~/wardrobe && git pull && docker compose up -d --build
```
Контейнеры перезапускаются сами при перезагрузке сервера (`restart: unless-stopped`).

## Частые проблемы
| Симптом | Причина |
|---|---|
| Сайт не открывается / нет сертификата | закрыт порт 80 или 443: проверьте Security List **и** iptables (шаг 2); `docker compose logs caddy` |
| Вход не держится, cookie не ставится | открыли по `http://`, а не `https://` (в production cookie только по HTTPS) |
| Письмо ведёт на `localhost` | не задан `APP_URL` |
| `Out of capacity` при создании ARM-машины | нет свободных ресурсов в регионе, повторить позже или сменить Availability domain |
| Сборка падает по памяти на 1 GB | добавить swap: `sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile` |

Oracle может остановить простаивающие бесплатные виртуальные машины, поэтому накануне защиты проверьте, что сайт открывается.

## Что здесь относится к критерию «IaaS + Docker»
- **IaaS:** Oracle Cloud Infrastructure, вы сами создаёте VM, сеть (VCN, Security List), ставите ОС и Docker.
- **Docker:** `Dockerfile` (многоэтапная сборка React → Express), `docker-compose.yml` (приложение + Caddy с HTTPS).
