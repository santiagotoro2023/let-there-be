# What of NGINX works here

Version 1.30.9. NGINX has no interface of its own: everything is set in its files, and every file of its folder can be written under Files. So any directive works here, apart from those in the second list. The form of a site covers what most sites need, and "More lines for NGINX" takes the rest of one. The states are explained in `docs/CONNECTORS.md`, "Coverage".

## The command line

From `nginx -h`.

| Name | What it does | Place here | State |
|---|---|---|---|
| `-v` | Version | Settings of the app, "Version" | done |
| `-V` | How it was built | Read by the agent, to know what it understands | same |
| `-t` | Tests the files | "Check the change", before every change | done |
| `-T` | Shows all files that count | Files, "NGINX reads it" | done |
| `-q` | Says less while testing | We want to hear everything | impossible |
| `-s stop` | Stops at once | Nobody would get to any app. Turning off one site is on its page. The machine itself is stopped in Proxmox | next |
| `-s quit` | Stops once everybody is served | The same | next |
| `-s reopen` | Begins new log files | Debian does that every night by itself | same |
| `-s reload` | Takes over the files | Happens with "Apply" | done |
| `-p` | Another folder | The agent finds it by itself | same |
| `-e` | Another error log | Written in the files | same |
| `-c` | Another main file | The agent finds it by itself | same |
| `-g` | Directives from outside the files | Belongs to the start of the service | original only |

## What cannot be written here

These stay where somebody has written them by hand. New ones are refused, because they would run programs or change who NGINX is.

| Name | What it does | Reason | State |
|---|---|---|---|
| `load_module` | Loads a program into NGINX | Whoever got hold of our key would be root there (`docs/AGENT.md`) | original only |
| `perl` | Runs Perl | The same | original only |
| `perl_modules` | Where Perl finds its modules | The same | original only |
| `perl_require` | Loads a Perl module | The same | original only |
| `perl_set` | A variable from Perl | The same | original only |
| `js_import` | Loads JavaScript | The same | original only |
| `js_path` | Where JavaScript is found | The same | original only |
| `ssl_engine` | Hands keys to another program | The same | original only |
| `daemon` | Whether it runs in the background | The same | original only |
| `user` | As whom it runs | The same | original only |
| `pid` | Where its number is written | The same | original only |
| `master_process` | Whether it has helpers | The same | original only |
| `working_directory` | Where it stands while it runs | The same | original only |
| `env` | Hands on settings of the system | The same | original only |
| `lock_file` | Where its locks are | The same | original only |
