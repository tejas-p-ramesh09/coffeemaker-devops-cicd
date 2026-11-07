# CoffeeMaker Staging Deployment

This directory contains the Ansible configuration used to deploy CoffeeMaker to a staging VM.

## Prerequisites

- Ansible installed on the control machine.
- The `community.docker` Ansible collection installed.
- SSH access to an Ubuntu VM with Python 3 and Docker installed.
- Permission to run Docker commands on the VM.
- Network access to Docker Hub.
- NC State VPN access when connecting from outside the campus network.

The staging VM runs the application in a Docker container on port 3000.

## Inventory Configuration

Copy the example inventory:

```bash
cp ansible/inventory/staging.ini.example ansible/inventory/staging.ini
```

Edit `ansible/inventory/staging.ini`:

```ini
[staging]
coffeemaker-staging ansible_host=YOUR_VM_HOSTNAME ansible_user=YOUR_VM_USERNAME
```

The local `staging.ini` file is excluded from Git. Do not store passwords or private keys in the inventory.

The staging variables are defined in `ansible/inventory/group_vars/staging.yml`.

## Verify Connectivity

From the repository root:

```bash
ansible -i ansible/inventory/staging.ini staging \
  -m ansible.builtin.ping -k
```

A successful result includes `"ping": "pong"`.

## Deploy CoffeeMaker

The Docker image is published to:

`jmuthuk/coffee-delivery-service`

Deploy a specific image using its full Git commit SHA:

```bash
ansible-playbook \
  -i ansible/inventory/staging.ini \
  ansible/playbooks/staging.yml \
  -e "coffeemaker_image_tag=<PUBLISHED_COMMIT_SHA>" \
  -k
```

Replace `<PUBLISHED_COMMIT_SHA>` with a tag that exists on Docker Hub.

The playbook rejects an empty tag or `latest`, pulls the selected image, and starts the `coffeemaker-staging` container.

## Deployment Validation

After starting the container, the playbook checks:

1. `GET /health` returns HTTP 200 and `status: ok`.
2. `GET /coffees` returns a nonempty menu.
3. `POST /order` successfully creates a test order and returns HTTP 201.
4. `GET /orders` contains the submitted order.

If a required check fails, Ansible exits with a nonzero status. A CI/CD workflow can use that exit status to stop the release.

The smoke tests create an order in the application's in-memory staging data.

## Verify the Container

Connect to the VM and run:

```bash
docker ps
```

The `coffeemaker-staging` container should be running and healthy, with port 3000 published.

## Repeatability

Running the playbook again with the same image and configuration should not recreate the container.

During testing, the deployment tasks completed without changes on a second run.

## GitHub Actions Staging Automation

CoffeeMaker uses dedicated self-hosted GitHub Actions runners for CI and staging deployment.

- `coffeemaker-ci`: Runs CI, security checks, and Docker image publishing.
- `coffeemaker-staging`: Runs staging deployment and validation on the Ubuntu staging VM.

The staging runner uses the custom label `coffeemaker-staging` so deployment jobs target the correct machine.

### Automated Deployment Flow

The workflow is defined in `.github/workflows/docker-publish.yml`.

1. A push to `main` triggers the Docker publishing workflow.
2. The `build-and-push` job builds the CoffeeMaker image and publishes it to Docker Hub using the Git commit SHA.
3. After publishing succeeds, the `deploy-staging` job runs on the dedicated staging runner.
4. Ansible pulls the SHA-tagged image and deploys it to the staging container.
5. The playbook runs health and API smoke tests. A failed check causes the deployment job to fail.

Staging deployment runs after a successful Docker image build and publish. The workflow can be triggered by a successful Security run on `main` or manually through GitHub Actions. Production deployment has additional restrictions and does not run from a manual dispatch.

### Local Ansible Execution

Because the GitHub Actions runner is installed directly on the staging VM, it uses `ansible/inventory/staging-local.ini`.

This inventory uses `ansible_connection=local`, so the deployment does not require an SSH connection from the runner to the same VM.

Ansible is installed in:

`/home/tpavula/coffeemaker-ansible-venv`

The environment includes Ansible, the `community.docker` collection, and the Python `requests` package required by the Docker modules.

The runner executes the playbook using the virtual environment's `ansible-playbook` executable. The VM user must have Docker access without sudo.

The existing `staging.ini` inventory remains available for manual deployment over SSH.

### Runner Service Management

The staging runner is managed by a user-level systemd service.

Check its status:

```bash
systemctl --user status coffeemaker-runner.service --no-pager
```

Start the runner:

```bash
systemctl --user start coffeemaker-runner.service
```

Stop the runner:

```bash
systemctl --user stop coffeemaker-runner.service
```

Check whether the user service can continue running after logout:

```bash
loginctl show-user tpavula -p Linger
```

The expected configuration is `Linger=yes`.

The runner must be active and registered with GitHub before it can accept staging deployment jobs.

### Runner Verification

The `.github/workflows/staging-runner-check.yml` workflow provides a manual check of the staging runner's operating system, Docker access, Ansible installation, and `community.docker` collection.

This workflow uses the `coffeemaker-staging` runner label and does not deploy the application.

### Testing Status

The staging deployment was successfully verified through GitHub Actions on November 5, 2026, after PR #31 was merged into `main`.

The `Docker Publish` workflow completed successfully:

- `Build & Push Image`: Passed.
- `Deploy to Staging`: Passed on the dedicated Ubuntu staging runner.
- Ansible deployment: `ok=11`, `changed=2`, `failed=0`, `unreachable=0`.
- Health endpoint and API smoke tests: Passed.

The deployed container was verified using `docker inspect`. Its image tag matched the Git commit deployed by the workflow:

`jmuthuk/coffee-delivery-service:44838024bb570f78468f4f3b5c3a9d78d226b362`

This confirms that GitHub Actions successfully built and published the image, deployed it through Ansible, and validated the application on staging.

The playbook's failure handling was tested separately by intentionally using an incorrect expected HTTP status. The playbook stopped with a failure as expected. A failed deployment has not yet been tested through GitHub Actions itself.

## Current Scope

The staging configuration supports manual deployment over SSH and automated deployment through a dedicated self-hosted GitHub Actions runner.

The complete Docker build, publish, staging deployment, and health/API validation workflow has been successfully tested.

Production blue-green deployment and automated rollback remain outside the scope of this staging configuration.

## Production Blue-Green Deployment

CoffeeMaker also supports Blue-Green production deployment using Docker, Nginx, and Ansible.

The production setup includes health checks, automated traffic switching, and rollback if post-switch verification fails.

See [Blue-Green Production Deployment](../docs/blue-green-deployment.md) for the architecture, deployment instructions, testing results, and GitHub Actions integration.
